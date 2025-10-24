import { describe, expect, test } from "@odoo/hoot";
import { mountWithCleanup } from "@web/../tests/web_test_helpers";
import { setupPosEnv, getFilledOrder } from "@point_of_sale/../tests/unit/utils";
import { SplitBillScreen } from "@pos_restaurant/app/screens/split_bill_screen/split_bill_screen";
import { definePosModels } from "@point_of_sale/../tests/unit/data/generate_model_definitions";

definePosModels();

describe("split_bill_screen.js", () => {
    test("globalDiscountPc", async () => {
        const store = await setupPosEnv();
        const order = await getFilledOrder(store);

        const productScreen = await mountWithCleanup(SplitBillScreen, {
            props: { orderUuid: order.uuid },
        });
        await store.applyDiscount(10);
        expect(productScreen.globalDiscountPc).toEqual(10);
    });

    test("splittedOrder", async () => {
        const store = await setupPosEnv();
        const order = await getFilledOrder(store);
        const screen = await mountWithCleanup(SplitBillScreen, {
            props: {
                orderUuid: order.uuid,
            },
        });

        await store.applyDiscount(10);

        const line = order.getOrderlines()[0];
        screen.onClickLine(line);
        await screen.createSplittedOrder();
        const splittedOrder = store.models["pos.order"].find((o) => o.id != order.id);
        const discountLine = splittedOrder.getOrderlines().find((ol) => ol.isDiscountLine === true);
        expect(Math.abs(discountLine.price_subtotal_incl).toString()).toBe(
            ((splittedOrder.amount_total + splittedOrder.amount_tax) * 0.1).toPrecision(2)
        );
    });
});
