# Part of Odoo. See LICENSE file for full copyright and licensing details.
from odoo import _, models

from odoo.addons.account.models.chart_template import template


class AccountChartTemplate(models.AbstractModel):
    _inherit = 'account.chart.template'

    def _load(self, template_code, company, install_demo, force_create=True):
        res = super()._load(template_code, company, install_demo, force_create)
        if template_code != 'be_asso':
            return res

        # Associate the profit and loss accounts for the rounding method
        profit_account = self.env['account.account'].search([
            ('company_ids', 'in', company.id),
            ('code', '=like', '743%'),
            ], limit=1)
        loss_account = self.env['account.account'].search([
            ('company_ids', 'in', company.id),
            ('code', '=like', '644%'),
            ], limit=1)
        rounding_method = self.env.ref('l10n_be.cash_rounding_be_05', raise_if_not_found=False)

        if profit_account and loss_account and rounding_method:
            rounding_method.write({
                'profit_account_id': profit_account.id,
                'loss_account_id': loss_account.id,
            })
        return res

    @template('be_asso')
    def _get_be_asso_template_data(self):
        return {
            'name': _('Associations and Foundations'),
            'parent': 'be',
            'code_digits': '6',
        }

    @template('be_asso', 'res.company')
    def _get_be_asso_res_company(self):
        return {
            self.env.company.id: {
                'account_fiscal_country_id': 'base.be',
                'bank_account_code_prefix': '550',
                'cash_account_code_prefix': '570',
                'transfer_account_code_prefix': '580',
            },
        }
