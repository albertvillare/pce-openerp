# -*- coding: utf-8 -*-

from odoo import models


class AccountMoveLine(models.Model):
    _inherit = "account.move.line"

    def _get_cogs_value(self):
        price_unit = super()._get_cogs_value()

        so_line = self.sale_line_ids and self.sale_line_ids[-1] or False
        if so_line:
            moves = so_line.move_ids.filtered(lambda m: m.state != 'cancel' and (m.is_out or m.is_dropship))
            boms = moves.bom_line_id.bom_id.filtered(lambda b: b.type == 'phantom')

            if not boms and so_line.product_id not in moves.product_id:
                # In the case where the product has no direct component in its bom or if it's a dropship, it won't be present in the stock moves boms.
                # We then take the first bom of the product.
                boms = self.env['mrp.bom']._bom_find(products=so_line.product_id, company_id=so_line.company_id.id, bom_type='phantom')[so_line.product_id]
            if boms:
                # If a bom was found, we consider the associated moves to be from a kit, and computed as one 'block'.
                moves = so_line.move_ids.filtered(lambda m: m.product_id.is_storable)
                price_unit = sum(moves.mapped('value')) / so_line.product_uom_qty if so_line.product_uom_qty else 0
                price_unit = so_line.product_uom_id._compute_price(price_unit, self.product_uom_id)
        return price_unit
