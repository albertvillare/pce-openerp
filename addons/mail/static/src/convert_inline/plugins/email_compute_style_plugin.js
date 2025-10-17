import { Plugin } from "@html_editor/plugin";
import { registry } from "@web/core/registry";
import { generateLonghands } from "@mail/convert_inline/style_utils";

const DIRECTION_VARIANTS = ["top", "right", "bottom", "left"];
const CONTOUR_VARIANTS = ["width", "style", "color"];

export class EmailComputeStylePlugin extends Plugin {
    static id = "computeStyle";
    static shared = ["getComputedStyle", "getStylePropertyValue"];

    resources = {
        shorthand_to_longhand_properties: {
            background: new Set(
                generateLonghands("background", ["color", "image", "repeat", "size"])
            ),
            border: new Set(generateLonghands("border", [DIRECTION_VARIANTS, CONTOUR_VARIANTS])),
            margin: new Set(generateLonghands("margin", [DIRECTION_VARIANTS])),
            padding: new Set(generateLonghands("padding", [DIRECTION_VARIANTS])),
            outline: new Set(generateLonghands("outline", [CONTOUR_VARIANTS])),
            "list-style": new Set(generateLonghands("list-style", ["type", "position"])),
        },
    };

    setup() {
        this.properties = new Set(); // properties to register in a snapshot
        this.computedStyles = new WeakMap(); // element to computed snapshot proxy
        this.shortHandToLonghand = this.getResource("shorthand_to_longhand_properties").reduce(
            (shortHandToLonghand, current) => {
                for (const property in current) {
                    shortHandToLonghand[property] = current[property].union(
                        shortHandToLonghand[property] ?? new Set()
                    );
                }
                return shortHandToLonghand;
            },
            {}
        );
    }

    cachedComputedStyleProxyHandler(element) {
        return {
            set: () => false,
            deleteProperty: () => false,
            get: (target, key, receiver) => {
                if (key in this.shortHandToLonghand) {
                    throw new Error(`Use longhand properties instead of ${key}`);
                }
                if (!(key in target)) {
                    this.registerStyleProperty(key);
                    this.getStaticStyle(element, target);
                }
                return Reflect.get(target, key, receiver);
            },
        };
    }

    registerStyleProperty(propertyName) {
        if (propertyName in this.shortHandToLonghand) {
            const propertyNames = this.shortHandToLonghand[propertyName];
            for (const longHandProperty of propertyNames) {
                this.registerStyleProperty(longHandProperty);
            }
        } else if (!this.properties.has(propertyName)) {
            this.properties.add(propertyName);
        }
    }

    getStaticStyle(element, staticStyle = {}) {
        const computedStyle = element.ownerDocument.defaultView.getComputedStyle(element);
        for (const propertyName of this.properties) {
            if (!(propertyName in staticStyle)) {
                staticStyle[propertyName] = computedStyle.getPropertyValue(propertyName);
            }
        }
        return staticStyle;
    }

    /**
     * Returns a cached view of `getComputedStyle`. The cache is long-lived if the element is in
     * the reference HTML, because the reference does not change during conversion, and the cache
     * can be reused if this function is called on the same element.
     * The cache is short-lived otherwise (it has its own scope), and a new call to this function
     * will essentially generate a call to `getComputedStyle`.
     *
     * @param {HTMLElement} element
     * @returns {Object} cached style
     */
    getComputedStyle(element) {
        if (this.config.referenceDocument.contains(element)) {
            // Only the style of an element inside the referenceDocument can be cached, as
            // the HTML and CSS content inside that document are fixed during conversion.
            const cachedStyle =
                this.computedStyles.get(element) ??
                new Proxy({}, this.cachedComputedStyleProxyHandler(element));
            this.computedStyles.set(element, cachedStyle);
            return cachedStyle;
        }
        return new Proxy({}, this.cachedComputedStyleProxyHandler(element));
    }

    /**
     * Convenience function to get a single property value using the cache.
     * Prefer usage of `this.getComputedStyle` for elements outside of the
     * `reference` if multiple measures have to be made on the same element.
     */
    getStylePropertyValue(element, propertyName) {
        return this.getComputedStyle(element)[propertyName];
    }
}

registry
    .category("mail-html-conversion-plugins")
    .add(EmailComputeStylePlugin.id, EmailComputeStylePlugin);
