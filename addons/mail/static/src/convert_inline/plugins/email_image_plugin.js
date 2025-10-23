import { Plugin } from "@html_editor/plugin";
import { registry } from "@web/core/registry";
import { getImageSrc } from "@html_editor/utils/image";
import { loadImage } from "@html_editor/utils/image_processing";
import { useShorthands } from "@mail/convert_inline/plugins/hooks";
import { fonts } from "@html_editor/utils/fonts";

export class EmailImagePlugin extends Plugin {
    static id = "image";
    static dependencies = ["computeStyle"];
    resources = {
        load_reference_content_handlers: () => this.loadImages(this.config.reference),
        pre_process_reference_handlers: () => this.fontToImg(this.config.reference),
    };

    setup() {
        useShorthands(this, "computeStyle", [
            "getComputedStyle",
            "getHeight",
            "getStylePropertyValue",
            "getWidth",
        ]);
    }

    /**
     * Convert font icons to images.
     *
     * @param {HTMLElement} root - the element in which the font icons have to be
     *                           converted to images
     */
    fontToImg(root) {
        for (const font of root.querySelectorAll(".fa")) {
            let icon, content;
            fonts.fontIcons.find((fontIcon) =>
                fonts.getCssSelectors(fontIcon.parser).find((data) => {
                    if (font.matches(data.selector.replace(/::?before/g, ""))) {
                        icon = data.names[0].split("-").shift();
                        content = data.css.match(/content:\s*['"]?(.)['"]?/)[1];
                        return true;
                    }
                })
            );
            if (content) {
                const color = this.getStylePropertyValue(font, "color").replace(/\s/g, "");
                let backgroundColoredElement = font;
                let bg, isTransparent;
                do {
                    bg = this.getStylePropertyValue(
                        backgroundColoredElement,
                        "background-color"
                    ).replace(/\s/g, "");
                    isTransparent = bg === "transparent" || bg === "rgba(0,0,0,0)";
                    backgroundColoredElement = backgroundColoredElement.parentElement;
                } while (isTransparent && backgroundColoredElement);
                if (bg === "rgba(0,0,0,0)" && isTransparent) {
                    // default on white rather than black background since opacity
                    // is not supported.
                    bg = "rgb(255,255,255)";
                }
                const style = font.getAttribute("style");
                const width = this.getWidth(font);
                const height = this.getHeight(font);
                const lineHeight = this.getStylePropertyValue(font, "line-height");
                // Compute the padding.
                // First get the dimensions of the icon itself (::before)
                font.style.setProperty("height", "fit-content");
                font.style.setProperty("width", "fit-content");
                font.style.setProperty("line-height", "normal");
                const intrinsicWidth = this.getWidth(font);
                const intrinsicHeight = this.getHeight(font);
                const hPadding = width && intrinsicWidth && (width - intrinsicWidth) / 2;
                const vPadding = height && intrinsicHeight && (height - intrinsicHeight) / 2;
                let padding = "";
                if (hPadding || vPadding) {
                    padding = vPadding ? vPadding + "px " : "0 ";
                    padding += hPadding ? hPadding + "px" : "0";
                }
                const image = this.config.referenceDocument.createElement("img");
                image.setAttribute("width", intrinsicWidth);
                image.setAttribute("height", intrinsicHeight);
                image.setAttribute(
                    "src",
                    `/mail/font_to_img/${content.charCodeAt(0)}/${encodeURIComponent(
                        color
                    )}/${encodeURIComponent(bg)}/${Math.max(
                        1,
                        Math.round(intrinsicWidth)
                    )}x${Math.max(1, Math.round(intrinsicHeight))}`
                );
                image.setAttribute("data-class", font.getAttribute("class"));
                image.setAttribute("data-style", style);
                image.setAttribute("style", style);
                image.style.setProperty("box-sizing", "border-box"); // keep the fontawesome's dimensions
                image.style.setProperty("line-height", lineHeight);
                image.style.setProperty("width", intrinsicWidth + "px");
                image.style.setProperty("height", intrinsicHeight + "px");
                image.style.setProperty("vertical-align", "unset"); // undo Bootstrap's default (middle).
                if (!padding) {
                    image.style.setProperty("margin", this.getStylePropertyValue(font, "margin"));
                }
                // For rounded images, apply the rounded border to a wrapper, make
                // sure it doesn't get applied to the image itself so the image
                // doesn't get cropped in the process.
                const wrapper = this.config.referenceDocument.createElement("span");
                wrapper.style.setProperty("display", "inline-block");
                wrapper.append(image);
                font.before(wrapper);
                if (font.classList.contains("mx-auto")) {
                    wrapper.parentElement.style.textAlign = "center";
                }
                font.remove();
                wrapper.style.setProperty("padding", padding);
                const wrapperWidth =
                    width +
                    ["left", "right"].reduce(
                        (sum, side) =>
                            sum +
                            (+this.getStylePropertyValue(image, `margin-${side}`).replace(
                                "px",
                                ""
                            ) || 0),
                        0
                    );
                wrapper.style.setProperty("width", wrapperWidth + "px");
                wrapper.style.setProperty("height", height + "px");
                wrapper.style.setProperty("vertical-align", "text-bottom");
                wrapper.style.setProperty("background-color", image.style.backgroundColor);
                wrapper.setAttribute(
                    "class",
                    font
                        .getAttribute("class")
                        .replace(new RegExp("(^|\\s+)" + icon + "(-[^\\s]+)?", "gi"), "") // remove inline font-awsome style
                );
            } else {
                font.remove();
            }
        }
    }

    /**
     * Return promises for every image to control when they have their final
     * rendered dimensions.
     * Background images do not influence their content dimensions so they don't
     * have to be waited for.
     */
    loadImages(root) {
        const promises = [];
        for (const img of root.querySelectorAll("img")) {
            promises.push(loadImage(getImageSrc(img)));
        }
        return promises;
    }
}

registry.category("mail-html-conversion-plugins").add(EmailImagePlugin.id, EmailImagePlugin);
