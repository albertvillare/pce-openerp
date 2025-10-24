from odoo import fields, models


class ResCompany(models.Model):
    _inherit = "res.company"

    l10n_fr_pdp_enabled = fields.Boolean(
        string="Enable PDP E-reporting",
        help="Activate Flux 10 e-reporting generation for this company.",
    )
