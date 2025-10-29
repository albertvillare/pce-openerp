import re

from odoo import models


class PosEdiXmlUBL21Jo(models.AbstractModel):
    _name = 'pos.edi.xml.ubl_21.jo'
    _inherit = ['account.edi.xml.ubl_21.jo', 'pos.edi.xml.ubl_21']
    _description = 'UBL 2.1 (JoFotara) for PoS Orders'

    def _get_general_note_and_return_reason(self, vals):
        general_note = vals['pos_order'].general_note
        if vals['document_type'] == 'credit_note':
            return_reason_regex = r'\nReturn Reason:.*$'
            return_reason_match = re.search(return_reason_regex, general_note, flags=re.MULTILINE)
            if return_reason_match:
                general_note = re.sub(return_reason_regex, '', general_note, flags=re.MULTILINE)
                return_reason = return_reason_match.group(0)[16:]
                return general_note, return_reason
        else:
            return general_note, ' '  # whitespace is used for return_reason to avoid deleting the tag

    def _get_document_template(self, vals):
        return super()._get_document_template({**vals, 'document_type': 'invoice'})

    def _get_document_nsmap(self, vals):
        return super()._get_document_nsmap({**vals, 'document_type': 'invoice'})

    def _get_tags_for_document_type(self, vals):
        return {
            'document_type_code': 'cbc:InvoiceTypeCode',
            'monetary_total': 'cac:LegalMonetaryTotal',
            'document_line': 'cac:InvoiceLine',
            'line_quantity': 'cbc:InvoicedQuantity',
        }

    def _add_pos_order_config_vals(self, vals):
        super()._add_pos_order_config_vals(vals)
        vals['general_note'], vals['return_reason'] = self._get_general_note_and_return_reason(vals)

    def _add_document_currency_vals(self, vals):
        super()._add_document_currency_vals(vals)
        vals['currency_name'] = 'JO'

    def _add_pos_order_base_lines_vals(self, vals):
        super()._add_pos_order_base_lines_vals(vals)
        self._add_document_discount_vals(vals)

    def _add_document_discount_vals(self, vals):
        discount_amount = 0
        discount_amount_currency = 0
        for base_line in vals['base_lines']:
            new_vals = {**vals, 'base_line': base_line}
            self._add_document_line_gross_subtotal_and_discount_vals(new_vals)
            discount_amount += abs(new_vals['discount_amount'])
            discount_amount_currency += abs(new_vals['discount_amount_currency'])
        vals['discount_amount'] = discount_amount
        vals['discount_amount_currency'] = discount_amount_currency

    def _add_pos_order_header_nodes(self, document_node, vals):
        pos_order = vals['pos_order']
        document_node.update({
            'cbc:ProfileID': {'_text': 'reporting:1.0'},
            'cbc:ID': {'_text': (pos_order.name or '').replace('/', '_')},
            'cbc:UUID': {'_text': pos_order.l10n_jo_edi_pos_uuid},
            'cbc:IssueDate': {'_text': pos_order.date_order.date()},
            'cbc:InvoiceTypeCode': {'_text': 388 if vals['document_type'] == 'invoice' else 381, 'name': '021'},
            'cbc:Note': {'_text': vals['general_note']},
            'cbc:DocumentCurrencyCode': {'_text': pos_order.currency_id.name},
            'cbc:TaxCurrencyCode': {'_text': pos_order.currency_id.name},
            **({
                'cac:BillingReference': {
                    'cac:InvoiceDocumentReference': {
                        'cbc:ID': {'_text': (pos_order.refunded_order_id.name or '').replace('/', '_')},
                        'cbc:UUID': {'_text': pos_order.refunded_order_id.l10n_jo_edi_pos_uuid},
                        'cbc:DocumentDescription': {
                            '_text': self.format_float(abs(pos_order.refunded_order_id.amount_total), vals['currency_dp']),
                        },
                    },
                }
            } if vals['document_type'] == 'credit_note' else {}),
            'cac:AdditionalDocumentReference': {
                'cbc:ID': {'_text': 'ICV'},
                'cbc:UUID': {'_text': pos_order.id},
            },
        })

    def _add_pos_order_accounting_customer_party_nodes(self, document_node, vals):
        super()._add_pos_order_accounting_customer_party_nodes(document_node, vals)
        if vals['document_type'] == 'invoice':
            document_node['cac:AccountingCustomerParty'].update({
                'cac:AccountingContact': {
                    'cbc:Telephone': {'_text': self._sanitize_phone(vals['customer'].phone or vals['customer'].mobile)}
                },
            })
        document_node['cac:SellerSupplierParty'] = {
            'cac:Party': {
                'cac:PartyIdentification': {
                    'cbc:ID': {'_text': vals['pos_order'].company_id.l10n_jo_edi_sequence_income_source},
                },
            },
        }

    def _add_pos_order_payment_means_nodes(self, document_node, vals):
        if vals['document_type'] == 'credit_note':
            document_node['cac:PaymentMeans'] = {
                'cbc:PaymentMeansCode': {'listID': 'UN/ECE 4461', '_text': 10},
                'cbc:InstructionNote': {'_text': vals['return_reason']},
            }

    def _get_party_node(self, vals):
        partner = vals['partner']
        commercial_partner = partner.commercial_partner_id
        is_customer = vals['role'] == 'customer'
        return {
            **({
                'cac:PartyIdentification': {
                    'cbc:ID': {'_text': commercial_partner.vat, 'schemeID': 'TN'},
                },
            } if vals['document_type'] == 'invoice' and is_customer else {}),
            'cac:PostalAddress': self._get_address_node(vals),
            'cac:PartyTaxScheme': {
                **({
                    'cbc:CompanyID': {'_text': commercial_partner.vat},
                } if vals['document_type'] == 'invoice' or not is_customer else {}),
                'cac:TaxScheme': {
                    'cbc:ID': {'_text': 'VAT'}
                },
            },
            **({
                'cac:PartyLegalEntity': {
                    'cbc:RegistrationName': {'_text': commercial_partner.name},
                },
            } if vals['document_type'] == 'invoice' or not is_customer else {}),
        }

    def _get_address_node(self, vals):
        partner = vals['partner']
        country = partner['country_id']
        state = partner['state_id']

        return {
            **({
                'cbc:PostalZone': {'_text': partner.zip},
                'cbc:CountrySubentityCode': {'_text': state.code},
            } if vals['document_type'] == 'invoice' else {}),
            'cac:Country': {
                'cbc:IdentificationCode': {'_text': country.code},
            },
        }

    def _add_pos_order_allowance_charge_nodes(self, document_node, vals):
        document_node['cac:AllowanceCharge'] = {
            'cbc:ChargeIndicator': {'_text': 'false'},
            'cbc:AllowanceChargeReason': {'_text': 'discount'},
            'cbc:Amount': {
                '_text': self.format_float(vals['discount_amount_currency'], vals['currency_dp']),
                'currencyID': 'JO',
            },
        }

    def _add_pos_order_tax_total_nodes(self, document_node, vals):
        pass

    def _add_pos_order_monetary_total_nodes(self, document_node, vals):
        monetary_total_tag = self._get_tags_for_document_type(vals)['monetary_total']
        currency_suffix = vals['currency_suffix']

        document_node[monetary_total_tag] = {
            'cbc:TaxExclusiveAmount': {
                '_text': self.format_float(vals[f'tax_exclusive_amount{currency_suffix}'] + vals[f'discount_amount{currency_suffix}'], vals['currency_dp']),
                'currencyID': vals['currency_name'],
            },
            'cbc:TaxInclusiveAmount': {
                '_text': self.format_float(vals[f'tax_inclusive_amount{currency_suffix}'], vals['currency_dp']),
                'currencyID': vals['currency_name'],
            },
            'cbc:AllowanceTotalAmount': {
                '_text': self.format_float(vals[f'discount_amount{currency_suffix}'], vals['currency_dp']),
                'currencyID': vals['currency_name'],
            },
            'cbc:PayableAmount': {
                '_text': self.format_float(vals[f'tax_inclusive_amount{currency_suffix}'], vals['currency_dp']),
                'currencyID': vals['currency_name'],
            },
        }

    def _get_pos_order_line_node(self, vals):
        self._add_pos_order_line_vals(vals)

        line_node = {}
        self._add_pos_order_line_id_nodes(line_node, vals)
        self._add_pos_order_line_note_nodes(line_node, vals)
        self._add_pos_order_line_amount_nodes(line_node, vals)
        self._add_pos_order_line_item_nodes(line_node, vals)
        # self._add_pos_order_line_tax_total_nodes(line_node, vals)
        self._add_pos_order_line_price_nodes(line_node, vals)
        self._add_pos_order_line_allowance_charge_nodes(line_node, vals)
        return line_node

    def _add_pos_order_line_item_nodes(self, line_node, vals):
        product = vals['base_line']['product_id']
        line_node['cac:Item'] = {
            'cbc:Name': {'_text': product.name},
        }

    def _add_document_line_price_nodes(self, line_node, vals):
        currency_suffix = vals['currency_suffix']

        line_node['cac:Price'] = {
            'cbc:PriceAmount': {
                '_text': self.format_float(
                    vals[f'gross_price_unit{currency_suffix}'],
                    vals['currency_dp'],
                ),
                'currencyID': vals['currency_name'],
            },
        }

    def _add_pos_order_line_allowance_charge_nodes(self, line_node, vals):
        line_node['cac:Price']['cac:AllowanceCharge'] = {
            'cbc:ChargeIndicator': {'_text': 'false'},
            'cbc:AllowanceChargeReason': {'_text': 'DISCOUNT'},
            'cbc:Amount': {
                '_text': self.format_float(vals['discount_amount_currency'], vals['currency_dp']),
                'currencyID': 'JO',
            },
        }
