import { registry } from "@web/core/registry";
import { onMounted, useEffect, useState } from "@odoo/owl";
import { IframeWrapperField } from "@web/views/fields/iframe_wrapper/iframe_wrapper_field";

export class MailingPreviewIframe extends IframeWrapperField {
    static template = "mass_mailing.MailingPreviewIframe";
    static components = { IframeWrapperField };

    setup() {
        super.setup();
        this.state = useState({
            isMobile: false,
        });

        onMounted(() => {
            this.disableLinks(this.iframeRef.el.contentDocument.body.querySelectorAll("a"));
        });

        useEffect(
            () => {
                const iframe = this.iframeRef.el;
                if (this.state.isMobile) {
                    iframe.style.width = "367px";
                    iframe.style.height = "668px";
                    iframe.style.transform = "";
                } else {
                    const realWidth = 1440;
                    const previewWidth = 940;
                    const scale = previewWidth / realWidth;
                    iframe.style.width = realWidth + "px";
                    iframe.style.height = "100vh";
                    iframe.style.transform = `scale(${scale})`;
                    iframe.style.transformOrigin = "top left";
                }
            },
            () => [this.state.isMobile]
        );
    }

    mobilePreview() {
        this.state.isMobile = true;
    }

    desktopPreview() {
        this.state.isMobile = false;
    }

    disableLinks(links) {
        for (const link of links) {
            link.addEventListener("click", (e) => e.preventDefault());
        }
    }
}

export const mailingPreviewIframe = {
    component: MailingPreviewIframe,
    supportedTypes: ["html"],
};

registry.category("fields").add("mailing_preview_iframe", mailingPreviewIframe);
