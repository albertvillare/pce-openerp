import { Plugin } from "@html_editor/plugin";
import { registry } from "@web/core/registry";
import { splitSelectorAroundCommasOutsideParentheses } from "../style_utils";

const SELECTORS_IGNORE = /(^\*$|:hover|:before|:after|:active|:link|::|')|@page/;

export class ClassStyle {

}

export class EmailClassToStylePlugin extends Plugin {
    static id = "classToStyle";
    static defaultConfig = {
        ClassStyle,
    };
    static shared = [];

    resources = {

    };

    setup() {
        this.classStyles = new WeakMap(); // element to ClassStyle instance
    }

    classToStyle(element) {
        const cssRules = this.getCSSRules(this.config.referenceDocument);
    }

    /**
     * Parse through the given document stylesheets, preprocess(*) them and return
     * the result as an array of objects, each containing a selector string , a
     * style object and a specificity number. Preprocessing involves grouping
     * whatever rules can be grouped together and precomputing their specificity so
     * as to sort them appropriately.
     *
     * @param {Document} doc
     * @returns {Object[]} Array<{selector: string;
     *                            style: {[styleName]: string};
     *                            specificity: number;}>
     */
    getCSSRules(doc) {
        const cssRules = [];
        for (const sheet of [...doc.styleSheets, ...doc.adoptedStyleSheets]) {
            let rules;
            try {
                rules = sheet.cssRules;
            } catch (e) {
                console.warn("Can't read the css rules of: " + sheet.href, e);
                continue;
            }
            for (const rule of rules || []) {
                const subRules = [rule];
                const conditionText = rule.conditionText;
                const minWidthMatch = conditionText && conditionText.match(/\(min-width *: *(\d+)/);
                const minWidth = minWidthMatch && +(minWidthMatch[1] || "0");
                if (minWidth && minWidth >= 768) {
                    // Medium min-width media queries should be included.
                    // eg., .container has a default max-width for all screens.
                    let mediaRules;
                    try {
                        mediaRules = rule.cssRules;
                        subRules.push(...mediaRules);
                    } catch (e) {
                        console.warn(
                            `Can't read the css rules of: ${sheet.href} (${conditionText})`,
                            e
                        );
                    }
                }
                for (const subRule of subRules) {
                    const selectorText = subRule.selectorText || "";
                    // Split selectors, making sure not to split at commas in parentheses.
                    for (const selector of splitSelectorAroundCommasOutsideParentheses(
                        selectorText
                    )) {
                        if (selector && !SELECTORS_IGNORE.test(selector)) {
                            cssRules.push({ selector: selector.trim(), rawRule: subRule });
                        }
                    }
                }
            }
        }
    }
}

registry
    .category("mail-html-conversion-plugins")
    .add(EmailClassToStylePlugin.id, EmailClassToStylePlugin);
