import { registry } from "@web/core/registry";
import { Base } from "./related_models";
import { _t } from "@web/core/l10n/translation";

export class PosPrepOrderGroup extends Base {
    static pythonModel = "pos.prep.order.group";

    setup(vals) {
        super.setup(vals);
    }

    get categories() {
        const config = this.models["pos.config"].getFirst();
        return config.preparationCategories;
    }

    get prepLines() {
        return this.prep_order_ids.flatMap((po) => po.prep_line_ids);
    }

    get lines() {
        return this.pos_order_ids.flatMap((po) => po.lines);
    }

    /**
     * Changes are now computed on several orders at the same time, in case of a split order
     * a preparation line quantity can be splitted on two orderlines.
     *
     * In this case we don't want to have any changes.
     */
    get changes() {
        const keyMaker = (line) => {
            const orderline = line.pos_order_line_id || line;
            const objectKey = {
                product_id: orderline.product_id.id,
                combo_parent_id: orderline.combo_parent_id?.id,
                combo_line_ids: orderline.combo_line_ids.map((c) => c.id).sort(),
                attribute_value_ids: orderline.attribute_value_ids.map((a) => a.id).sort(),
            };
            return JSON.stringify(objectKey);
        };

        const dataMaker = (prepOrPosLine, quantity) => {
            const line = prepOrPosLine.pos_order_line_id || prepOrPosLine;
            const product = line.product_id;
            const attributes = line.attribute_value_ids || [];
            return {
                basic_name: product.name,
                isCombo: Boolean(line.combo_line_ids?.length || line.combo_parent_id),
                product_id: product.id,
                attribute_value_names: attributes.map((a) => a.name),
                quantity: quantity,
                note: line?.getNote?.() || false,
                customer_note: line?.getCustomerNote?.() || false,
                pos_categ_id: product.pos_categ_ids[0]?.id || 0,
                pos_categ_sequence: product.pos_categ_ids[0]?.sequence || 0,
                group: line?.getCourse?.() || false,
            };
        };

        const preparationCategories = this.categories;
        const preparationLines = this.prepLines;
        const orderlines = this.lines;
        const existingQuantityStack = {};
        const changes = {
            quantity: 0,
            categoryCount: {},
            printerData: {
                addedQuantity: {},
                removedQuantity: {},
                noteUpdate: {},
            },
        };

        for (const prepLine of preparationLines) {
            const key = keyMaker(prepLine);

            if (!existingQuantityStack[key]) {
                existingQuantityStack[key] = {
                    quantity: 0,
                    preparationLines: [],
                };
            }

            existingQuantityStack[key].preparationLines.push(prepLine);
            existingQuantityStack[key].quantity += prepLine.quantity - prepLine.cancelled;
        }

        for (const orderline of orderlines) {
            const key = keyMaker(orderline);
            const product = orderline.product_id;
            const category = product.pos_categ_ids.find((c) => preparationCategories.has(c.id));

            if (!category) {
                orderline.setHasChange(false);
                continue;
            }

            if (existingQuantityStack[key]) {
                existingQuantityStack[key].quantity -= orderline.qty;
            }

            if (!existingQuantityStack[key] || existingQuantityStack[key].quantity < 0) {
                const qty = Math.abs(existingQuantityStack[key]?.quantity || orderline.qty);
                changes.quantity += qty;
                changes.printerData.addedQuantity[key] = dataMaker(orderline, qty);

                if (!changes.categoryCount[category.id]) {
                    changes.categoryCount[category.id] = {
                        name: category.name,
                        count: 0,
                    };
                }

                changes.categoryCount[category.id].count += qty;
                orderline.setHasChange(true);
                continue;
            }

            if (orderline.changeNote) {
                changes.printerData.noteUpdate[key] = dataMaker(orderline, 0);
                orderline.setHasChange(true);
                continue;
            }

            orderline.setHasChange(false);
        }

        for (const [key, data] of Object.entries(existingQuantityStack)) {
            if (data.quantity <= 0) {
                continue;
            }

            const line = data.preparationLines[0];
            const product = line.product_id;
            const category = product.pos_categ_ids.find((c) => preparationCategories.has(c.id));

            if (category) {
                if (!changes.categoryCount[category.id]) {
                    changes.categoryCount[category.id] = {
                        name: category.name,
                        count: 0,
                    };
                }

                changes.categoryCount[category.id].count -= data.quantity;
                changes.printerData.removedQuantity[key] = dataMaker(line, -data.quantity);
            }
        }

        changes.categoryCount = Object.values(changes.categoryCount);
        changes.printerData.addedQuantity = Object.values(changes.printerData.addedQuantity);
        changes.printerData.removedQuantity = Object.values(changes.printerData.removedQuantity);
        changes.printerData.noteUpdate = Object.values(changes.printerData.noteUpdate);

        if (changes.printerData.noteUpdate.length) {
            changes.categoryCount.push({
                count: changes.printerData.noteUpdate.length,
                name: _t("Note"),
            });
        }

        return changes;
    }

    updateLastOrderChange(opts = {}, originOrder) {
        if (opts.cancelled) {
            this.prep_order_ids?.forEach((po) =>
                po.prep_line_ids?.forEach((pl) => (pl.cancelled = pl.quantity))
            );
        } else {
            let prepOrder = null;
            for (const line of this.lines) {
                line.uiState.last_internal_note = line.getNote();
                line.uiState.last_customer_note = line.getCustomerNote();
                const prepLines = line.prep_line_ids || [];
                const prepQty = prepLines.reduce((sum, l) => sum + l.quantity - l.cancelled, 0);
                const lineDiff = line.getQuantity() - prepQty;
                if (lineDiff !== 0) {
                    if (lineDiff > 0) {
                        const order = (prepOrder ||= this.models["pos.prep.order"].create({
                            pos_order_id: originOrder,
                            prep_order_group_id: this,
                        }));
                        this.models["pos.prep.line"].create({
                            prep_order_id: order,
                            pos_order_line_id: line,
                            product_id: line.getProduct().id,
                            quantity: lineDiff,
                            cancelled: 0,
                            attribute_value_ids: line.attribute_value_ids,
                        });
                    } else {
                        let toCancel = -lineDiff;
                        for (const prepLine of [...prepLines].reverse()) {
                            const prep_line_qty = prepLine.quantity - prepLine.cancelled;
                            const cancelQty = Math.min(prep_line_qty, toCancel);
                            prepLine.cancelled += cancelQty;
                            toCancel -= cancelQty;
                            if (toCancel === 0) {
                                break;
                            }
                        }
                    }
                }
                line.setHasChange(false);
                line.uiState.savedQuantity = line.getQuantity();
            }

            originOrder.uiState.last_general_customer_note = originOrder.general_customer_note;
            originOrder.uiState.last_internal_note = originOrder.internal_note;
        }

        this.models["pos.prep.line"]
            .filter((l) => l.pos_order_line_id === undefined)
            .forEach((l) => {
                l.cancelled = l.quantity;
            });
    }
}

registry.category("pos_available_models").add(PosPrepOrderGroup.pythonModel, PosPrepOrderGroup);
