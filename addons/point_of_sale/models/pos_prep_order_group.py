from odoo import fields, models, api
from uuid import uuid4


class PosPrepOrderGroup(models.Model):
    _name = 'pos.prep.order.group'
    _description = 'Handle groups of preparation orders when splitting orders'
    _inherit = ['pos.load.mixin']

    pos_order_ids = fields.One2many('pos.order', 'prep_order_group_id', string='Orders')
    prep_order_ids = fields.One2many('pos.prep.order', 'prep_order_group_id', string='Preparation Orders')
    uuid = fields.Char(string='Uuid', readonly=True, default=lambda self: str(uuid4()), copy=False)

    @api.model
    def _load_pos_data_domain(self, data, config):
        return [('pos_order_ids', 'in', [order['id'] for order in data['pos.order']])]
