# Part of Odoo. See LICENSE file for full copyright and licensing details.

{
    "name": "France - PDP E-reporting",
    "version": "17.0.1.0.0",
    "category": "Accounting/Localizations/Reporting",
    "summary": "Building blocks for France PDP e-reporting flows",
    "author": "Odoo",
    "depends": [
        "base",
        "account",
        "account_edi",
        "account_peppol",
        "account_reports",
        "l10n_fr",
    ],
    "data": [
        "security/ir.model.access.csv",
        "data/pdp_cron.xml",
    ],
    "installable": True,
    "auto_install": False,
    "application": False,
    "license": "LGPL-3",
}
