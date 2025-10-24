from odoo import api, fields, models


class AccountMove(models.Model):
    _inherit = "account.move"

    @api.model
    def _get_l10n_fr_pdp_flow_domain(self, company, reporting_date):
        """Domain used to fetch moves eligible for PDP Flux 10 aggregation."""
        reporting_date = fields.Date.to_date(reporting_date)
        return [
            ("company_id", "=", company.id),
            ("state", "=", "posted"),
            ("move_type", "in", ("out_invoice", "out_refund", "out_receipt")),
            "|",
            ("invoice_date", "=", reporting_date),
            "&",
            ("invoice_date", "=", False),
            ("date", "=", reporting_date),
        ]

    def _get_l10n_fr_pdp_transaction_type(self):
        """Identify if the move belongs to Flux 10 (B2C domestic or international)."""
        self.ensure_one()
        partner = self.commercial_partner_id
        company_country = self.company_id.country_id
        partner_country = partner.country_id

        if not partner.vat:
            return "b2c"

        if partner_country and company_country and partner_country != company_country:
            return "international"

        return False
