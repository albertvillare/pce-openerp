import { SplitBillScreen } from "@pos_restaurant/app/screens/split_bill_screen/split_bill_screen";
import { patch } from "@web/core/utils/patch";

patch(SplitBillScreen.prototype, {
    setup() {
        super.setup();
        this.isTransferred = false;
    },
    get globalDiscountPc() {
        const discountLine = this.currentOrder.getDiscountLine();
        if (discountLine) {
            return discountLine.extra_tax_data?.discount_percentage;
        }
        return false;
    },
    async transferSplittedOrder(event) {
        this.isTransferred = true;
        super.transferSplittedOrder(event);
    },
    async handleSpecialLines(originalOrder, newOrder) {
        const discountpercentage =
            originalOrder.getDiscountLine()?.extra_tax_data?.discount_percentage;
        if (discountpercentage) {
            await this.pos.applyDiscount(discountpercentage, originalOrder);
            if (!this.isTransferred) {
                await this.pos.applyDiscount(discountpercentage, newOrder);
            }
        }
    },
});
