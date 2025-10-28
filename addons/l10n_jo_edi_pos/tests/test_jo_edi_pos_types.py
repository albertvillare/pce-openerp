from odoo.tests import tagged
from odoo.addons.l10n_jo_edi_pos.tests.jo_edi_pos_common import JoEdiPosCommon


@tagged('post_install_l10n', 'post_install', '-at_install')
class TestJoEdiPosTypes(JoEdiPosCommon):
    def test_jo_pos_income_invoice(self):
        self.company.l10n_jo_edi_taxpayer_type = 'income'
        self.company.l10n_jo_edi_sequence_income_source = '4419618'

        order_vals = {
            'name': 'EIN/998833/0',
            'date_order': '2022-09-27',
            'general_note': 'ملاحظات 2',
            'lines': [
                {
                    'product_id': self.product_a.id,
                    'price_unit': 3,
                    'qty': 44,
                    'discount': 1,
                },
            ],
        }
        order = self._l10n_jo_create_order(order_vals)

        expected_file = self._read_xml_test_file('type_1')
        generated_file = self.env['pos.edi.xml.ubl_21.jo']._export_pos_order(order)[0]
        self.assertXmlTreeEqual(
            self.get_xml_tree_from_string(generated_file),
            self.get_xml_tree_from_string(expected_file)
        )

    def test_jo_pos_income_refund(self):
        self.company.l10n_jo_edi_taxpayer_type = 'income'
        self.company.l10n_jo_edi_sequence_income_source = '4419618'

        order_vals = {
            'name': 'EIN00017',
            'lines': [
                {
                    'product_id': self.product_a.id,
                    'price_unit': 18.85,
                    'qty': 10,
                    'discount': 20,
                },
            ],
        }
        refund_vals = {
            'name': 'EIN998833',
            'date_order': '2022-09-27',
            'general_note': 'ملاحظات 2',
            'lines': [
                {
                    'price_unit': 3,
                    'qty': -44,
                    'discount': 1,
                },
            ],
        }
        refund = self._l10n_jo_create_order_refund(order_vals, 'Reversal of: EIN00017, change price', refund_vals)

        expected_file = self._read_xml_test_file('type_2')
        generated_file = self.env['pos.edi.xml.ubl_21.jo']._export_pos_order(refund)[0]
        self.assertXmlTreeEqual(
            self.get_xml_tree_from_string(generated_file),
            self.get_xml_tree_from_string(expected_file)
        )
