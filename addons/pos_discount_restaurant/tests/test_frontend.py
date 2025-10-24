# Part of Odoo. See LICENSE file for full copyright and licensing details.
from odoo.addons.pos_restaurant.tests.test_frontend import TestFrontendCommon
from odoo.addons.pos_discount.tests.test_taxes_global_discount import TestTaxesGlobalDiscountPOS


class TestFrontend(TestTaxesGlobalDiscountPOS, TestFrontendCommon):

    def test_global_discount_split(self):
        self.pos_config.with_user(self.pos_user).open_ui()
        self.start_pos_tour('SplitBillScreenTourTransfer')
