import { ownedElements, ownsElement } from "../shared/own-scope.interact.ts";
import { attachZoom, type ZoomControl } from "../shared/zoom.interact.ts";
import { renderImageOpener } from "./image.part.ts";
import { renderLightbox } from "./lightbox.part.ts";

/** 拡大のボタンで包む画像 */
export const LIGHTBOX_IMAGE_SELECTOR =
  "figure.mdmark-image img:not([data-nolightbox])";

// 拡大のボタン
const OPENER_SELECTOR = "button.mdmark-image-open";

// 押した所から離した所までがこの距離（px）以下なら、つかんで動かしたのではなく押したとみなす
const CLICK_SLOP = 4;

// 倍率を比べるときの誤差
const ZOOM_EPSILON = 0.001;

/** HTML 文字列の最初の要素を作る */
const elementFrom = <T extends Element>({
  html,
  type,
}: {
  html: string;
  type: abstract new () => T;
}): T => {
  const template = document.createElement("template");
  template.innerHTML = html;
  const element = template.content.firstElementChild;
  if (!(element instanceof type)) {
    throw new TypeError(`HTML の最初の要素が ${type.name} ではない`);
  }
  return element;
};

/** `root` の中の拡大のボタンを文書の順に並べ、今の配色で隠れている図の中のものを除いて返却する */
export const collectLightboxImages = (
  root: HTMLElement,
): HTMLButtonElement[] => {
  return ownedElements<HTMLButtonElement>({
    root,
    selector: OPENER_SELECTOR,
  }).filter((opener) => {
    const figure = opener.closest("figure");
    return figure === null || getComputedStyle(figure).display !== "none";
  });
};

/** 本文の画像を包む `figure` のキャプションの文字。無ければ空 */
const captionOf = (source: HTMLImageElement | null): string => {
  return (
    source?.closest("figure")?.querySelector("figcaption")?.textContent ?? ""
  );
};

/** 本文の画像の URL・代替テキスト・キャプションを、拡大の画像とキャプションに写す */
const copyImage = ({
  source,
  target,
}: {
  source: HTMLImageElement | null;
  target: { img: HTMLImageElement; caption: HTMLElement };
}): void => {
  const { img, caption } = target;
  img.src = source?.currentSrc || source?.src || "";
  img.alt = source?.alt ?? "";
  const text = captionOf(source);
  caption.textContent = text;
  caption.hidden = text === "";
};

/** 画像を拡大のボタンで包み、押すとライトボックスで開いて切り替え・拡大・縮小・移動を付ける。削除する関数を返却する */
export const attachLightbox = (root: HTMLElement): (() => void) => {
  const controller = new AbortController();
  const wrapped: Array<{ opener: HTMLButtonElement; img: HTMLImageElement }> =
    [];
  for (const img of ownedElements<HTMLImageElement>({
    root,
    selector: LIGHTBOX_IMAGE_SELECTOR,
  })) {
    const opener = elementFrom({
      html: renderImageOpener({
        alt: img.alt,
        img: "",
        icon: !img.hasAttribute("data-gif"),
      }),
      type: HTMLButtonElement,
    });
    img.replaceWith(opener);
    opener.prepend(img);
    wrapped.push({ opener, img });
  }

  let closeOpen: (() => void) | undefined;

  /** 押した拡大のボタンの画像からライトボックスを開く */
  const open = (opener: HTMLButtonElement): void => {
    const items = collectLightboxImages(root);
    let index = Math.max(0, items.indexOf(opener));
    const scroll = { x: window.scrollX, y: window.scrollY };
    const dialog = elementFrom({
      html: renderLightbox({
        src: "",
        alt: "",
        index: index + 1,
        total: items.length,
      }),
      type: HTMLDialogElement,
    });
    dialog.setAttribute("closedby", "any");
    const head = dialog.querySelector<HTMLElement>(".mdmark-lightbox-head");
    const stage = dialog.querySelector<HTMLElement>(".mdmark-lightbox-stage");
    const sizer = dialog.querySelector<HTMLElement>(".mdmark-lightbox-sizer");
    const img = dialog.querySelector<HTMLImageElement>("img");
    const caption = dialog.querySelector<HTMLElement>(
      ".mdmark-lightbox-caption",
    );
    const count = dialog.querySelector<HTMLElement>(".mdmark-lightbox-count");
    const prev = dialog.querySelector<HTMLButtonElement>('[data-tool="prev"]');
    const next = dialog.querySelector<HTMLButtonElement>('[data-tool="next"]');
    if (!head || !stage || !sizer || !img || !caption) {
      return;
    }
    const dialogController = new AbortController();
    const { signal } = dialogController;
    const view = { scale: 1, fit: 1, loading: 0 };
    let zoom: ZoomControl | undefined;

    /** 全体が収まる倍率で確認しているか */
    const atFit = (): boolean =>
      zoom === undefined || view.scale <= view.fit + ZOOM_EPSILON;

    /** 今の位置の画像・キャプション・枚数・切り替えのボタンを当て、読み込めたら全体が収まる倍率で拡大・縮小をもう一度付ける */
    const show = (): void => {
      zoom?.detach();
      zoom = undefined;
      sizer.removeAttribute("style");
      img.removeAttribute("style");
      copyImage({
        source: items[index]?.querySelector("img") ?? null,
        target: { img, caption },
      });
      if (count) {
        count.textContent = `${String(index + 1)} / ${String(items.length)}`;
      }
      if (prev) {
        prev.disabled = index <= 0;
      }
      if (next) {
        next.disabled = index >= items.length - 1;
      }
      view.loading += 1;
      const loading = view.loading;
      img
        .decode()
        .then(() => {
          if (loading !== view.loading || signal.aborted) {
            return;
          }
          const size = { width: img.naturalWidth, height: img.naturalHeight };
          img.style.width = `${String(size.width)}px`;
          img.style.height = `${String(size.height)}px`;
          zoom = attachZoom({
            viewport: stage,
            content: img,
            size,
            tools: head,
            keyTargets: [stage, head],
            onChange: ({ zoom: scale, fit }) => {
              view.scale = scale;
              view.fit = fit;
              const zoomed = scale > fit + ZOOM_EPSILON;
              stage.classList.toggle("is-zoomed", zoomed);
            },
          });
        })
        .catch(() => {});
    };

    /** 前後の画像へ送信する（端では切り替えない） */
    const go = (step: number): void => {
      const target = index + step;
      if (target < 0 || target >= items.length) {
        return;
      }
      index = target;
      show();
    };

    /** 受け取りと拡大・縮小を削除して `dialog` を削除し、フォーカスとスクロールの位置を開く前に戻す */
    const finish = (): void => {
      if (signal.aborted) {
        return;
      }
      dialogController.abort();
      zoom?.detach();
      dialog.remove();
      closeOpen = undefined;
      opener.focus({ preventScroll: true });
      if (window.scrollX !== scroll.x || window.scrollY !== scroll.y) {
        window.scrollTo(scroll.x, scroll.y);
      }
    };

    prev?.addEventListener(
      "click",
      () => {
        go(-1);
      },
      { signal },
    );
    next?.addEventListener(
      "click",
      () => {
        go(1);
      },
      { signal },
    );
    dialog.querySelector('[data-tool="close"]')?.addEventListener(
      "click",
      () => {
        dialog.close();
      },
      { signal },
    );
    // 全体が収まる倍率のときの左右の矢印キーで送信する。拡大中に動かした矢印キーは送信しない
    dialog.addEventListener(
      "keydown",
      (event) => {
        if (
          event.defaultPrevented ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          !atFit()
        ) {
          return;
        }
        const step =
          event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        if (step !== 0) {
          event.preventDefault();
          go(step);
        }
      },
      { signal },
    );
    // 画像の外の背景を押したら閉じる（`closedby` を持たないブラウザの `dialog` 自身も含む）。つかんで動かしたときは閉じない
    let down: { target: EventTarget | null; x: number; y: number } | undefined;
    dialog.addEventListener(
      "pointerdown",
      (event) => {
        down = { target: event.target, x: event.clientX, y: event.clientY };
      },
      { capture: true, signal },
    );
    dialog.addEventListener(
      "click",
      (event) => {
        const background = [dialog, stage, sizer];
        if (
          down !== undefined &&
          background.includes(down.target as HTMLElement) &&
          Math.hypot(event.clientX - down.x, event.clientY - down.y) <=
            CLICK_SLOP
        ) {
          dialog.close();
        }
        down = undefined;
      },
      { signal },
    );
    dialog.addEventListener("close", finish, { signal });

    root.append(dialog);
    dialog.showModal();
    closeOpen = () => {
      dialog.close();
      finish();
    };
    show();
  };

  root.addEventListener(
    "click",
    (event) => {
      const opener = (event.target as Element).closest<HTMLButtonElement>(
        OPENER_SELECTOR,
      );
      if (
        opener &&
        root.contains(opener) &&
        ownsElement({ root, element: opener }) &&
        closeOpen === undefined
      ) {
        open(opener);
      }
    },
    { signal: controller.signal },
  );

  return () => {
    closeOpen?.();
    controller.abort();
    for (const { opener, img } of wrapped) {
      opener.replaceWith(img);
    }
  };
};
