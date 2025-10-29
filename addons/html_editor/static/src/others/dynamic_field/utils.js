import { closestElement } from "@html_editor/utils/dom_traversal";

const QWEB_T_OUT = ["t-field", "t-out", "t-esc"];
const DUMMY_CONTENT_ATTRS = ["data-oe-demo", "data-oe-expression-readable"];

export function visitNode(el, callback) {
    const iterators = [[el]];
    while (iterators.length) {
        const it = iterators.pop();
        for (const _el of it) {
            const doChildren = callback(_el);
            if (doChildren === false) {
                continue;
            }
            iterators.push(_el.children);
        }
    }
}

/**
 * @param {HTMLElement} element
 */
export function getQwebVariables(element) {
    if (!element) {
        return {};
    }
    const nodeOeContext = element.closest("[oe-context]");
    let qwebVariables = nodeOeContext && JSON.parse(nodeOeContext.getAttribute("oe-context"));

    const isInHeaderFooter = closestElement(element, ".header,.footer");
    let defaultQwebVar;
    if (isInHeaderFooter) {
        const companyVars = Object.entries(qwebVariables).filter(
            ([k, v]) => v.model === "res.company"
        );
        defaultQwebVar = companyVars[0]?.[0];
        qwebVariables = Object.fromEntries(companyVars);
    } else {
        defaultQwebVar = element.closest("[t-foreach]")?.getAttribute("t-as") || "";
    }
    return {
        isInHeaderFooter,
        qwebVariables: qwebVariables || {},
        defaultQwebVar,
    };
}

export function normalizeQwebPlaceholders(document, node) {
    visitNode(node, (el) => {
        if (!QWEB_T_OUT.some((att) => el.hasAttribute(att))) {
            return true;
        }

        for (const dummyAttr of DUMMY_CONTENT_ATTRS) {
            if (!el.textContent.trim() && el.hasAttribute(dummyAttr)) {
                el.appendChild(document.createTextNode(el.getAttribute(dummyAttr)));
            }
        }
        return false;
    });
}

export function cleanQwebExpressionsForCopy(node) {
    Array.from(node.querySelectorAll("[data-oe-expression-readable],[data-oe-demo]")).forEach(
        (el) => {
            if (QWEB_T_OUT.some((attr) => el.hasAttribute(attr))) {
                el.replaceChildren();
            }
        }
    );
}

export function cleanQwebExpressionsForSave({ root }) {
    visitNode(root, (el) => {
        let doChildren = true;
        for (const dummyAttr of DUMMY_CONTENT_ATTRS) {
            if (el.hasAttribute(dummyAttr)) {
                if (el.textContent.trim() === el.getAttribute(dummyAttr)) {
                    el.replaceChildren();
                }
                doChildren = false;
            }
        }
        return doChildren;
    });
}

/**
 * @param {import("@html_editor/core/history_plugin").HistoryMutationRecord[]} records
 */
export function handleHistoryMutations(records) {
    const CUSTOM_BRANDING_ATTR = [
        "ws-view-id",
        "ws-call-key",
        "ws-call-group-key",
        "ws-real-children",
        "o-diff-key",
    ];

    for (const record of records) {
        if (record.type === "attributes") {
            if (record.attributeName === "contenteditable") {
                continue;
            }
            if (record.attributeName.startsWith("data-oe-t")) {
                continue;
            }
        }
        if (record.type === "childList") {
            record.addedTrees
                .map((tree) => tree.node)
                .forEach((el) => {
                    if (el.nodeType !== 1) {
                        return;
                    }
                    visitNode(el, (node) => {
                        CUSTOM_BRANDING_ATTR.forEach((attr) => {
                            node.removeAttribute(attr);
                        });
                        node.classList.remove("o_dirty");
                    });
                });
            const realRemoved = record.removedTrees
                .map((tree) => tree.node)
                .filter((n) => n.nodeType !== Node.COMMENT_NODE);
            if (!realRemoved.length && !record.addedTrees.length) {
                continue;
            }
        }

        let target = record.target;
        if (!target.isConnected) {
            continue;
        }
        if (target.nodeType !== Node.ELEMENT_NODE) {
            target = target.parentElement;
        }
        if (!target) {
            continue;
        }

        target = target.closest(`[ws-view-id]`);
        if (!target) {
            continue;
        }
        target.classList.add("o_dirty");
    }
}
