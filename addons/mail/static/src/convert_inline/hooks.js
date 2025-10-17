import { onWillDestroy, status, useComponent } from "@odoo/owl";
import { renderToElement } from "@web/core/utils/render";
import { MailHtmlConverter } from "@mail/convert_inline/email_html_converter";
import { registry } from "@web/core/registry";
import { loadAssetsWithToggleControls, loadIframe } from "@mail/convert_inline/iframe_utils";

/**
 * Hook to handle email HTML conversion in a mail HtmlField.
 * @returns {Object} bundleControls, an object allowing to toggle bundles inside
 *          the conversion iframe, and convertToEmailHtml, a function to convert
 *          a reference fragment (field value inside a DIV) to mail compliant HTML.
 */
export function useEmailHtmlConverter({ Plugins, bundles }) {
    const cmp = useComponent();
    const converter = new MailHtmlConverter(cmp.env.services);
    const referenceIframe = renderToElement("mail.EmailHtmlConverterReferenceIframe");
    document.body.append(referenceIframe);
    const { bundleControls, onAssetsLoaded } = loadAssetsWithToggleControls(
        referenceIframe,
        bundles
    );
    loadIframe(referenceIframe, () => {
        // The iframe body must exactly have the iframe horizontal dimensions.
        referenceIframe.contentDocument.body.setAttribute(
            "style",
            `margin: 0 !important;
            padding: 0 !important;`
        );
    });
    onAssetsLoaded.catch((error) => {
        if (status(cmp) === "destroyed") {
            // Ignore loading errors if the Component was destroyed, since the
            // iframe was removed, there is nothing to load for.
            return;
        }
        throw error;
    });
    onWillDestroy(() => {
        converter.destroy();
        referenceIframe.remove();
    });
    return {
        bundleControls,
        /**
         * @param {DocumentFragment} fragment reference content to convert as
         *        mail compliant HTML.
         * @returns {string} mail compliant HTML.
         */
        async convertToEmailHtml(fragment) {
            await onAssetsLoaded;
            const reference = renderToElement("mail.EmailHtmlConverterReference");
            reference.append(fragment);
            return converter.convertToEmailHtml({
                Plugins: Plugins ?? registry.category("mail-html-conversion-plugins").getAll(),
                reference,
                referenceDocument: referenceIframe.contentDocument,
            });
        },
    };
}
