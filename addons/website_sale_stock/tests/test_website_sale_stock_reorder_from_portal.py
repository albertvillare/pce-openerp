# Part of Odoo. See LICENSE file for full copyright and licensing details.

<<<<<<< 224aec2308bb7725bbba238037ba874c393a2e3b
from odoo import Command
||||||| c27d978ade9bcbea056933d8fb8b5a924e983bde
=======
import json
from uuid import uuid4

from odoo import Command
from odoo.http import root
>>>>>>> a9c4681b82ff751e48e97e68ac8a33e1192e7cae
from odoo.tests import tagged

from odoo.addons.base.tests.common import HttpCaseWithUserPortal

from odoo.addons.website_sale_stock.tests.common import WebsiteSaleStockCommon


@tagged('post_install', '-at_install')
<<<<<<< 224aec2308bb7725bbba238037ba874c393a2e3b
class TestWebsiteSaleStockReorderFromPortal(HttpCase, WebsiteSaleStockCommon):
||||||| c27d978ade9bcbea056933d8fb8b5a924e983bde
class TestWebsiteSaleStockReorderFromPortal(HttpCase):
=======
class TestWebsiteSaleStockReorderFromPortal(HttpCaseWithUserPortal):

>>>>>>> a9c4681b82ff751e48e97e68ac8a33e1192e7cae
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.website = cls.env['website'].get_current_website()
        cls.website.enabled_portal_reorder_button = True

<<<<<<< 224aec2308bb7725bbba238037ba874c393a2e3b
        cls.available_product = cls._create_product(name='available_product')
        cls.unavailable_product = cls._create_product(name='unavailable_product')
        cls.partially_available_product = cls._create_product(
            name='partially_available_product'
        )
        user_admin = cls.env.ref('base.user_admin')
        order = cls.env['sale.order'].create({
            'partner_id': user_admin.partner_id.id,
||||||| c27d978ade9bcbea056933d8fb8b5a924e983bde
        cls.available_product = cls.env['product.product'].create({
            'name': 'available_product',
            'type': 'product',
            'allow_out_of_stock_order': False,
            'sale_ok': True,
            'website_published': True,
        })
        cls.unavailable_product = cls.env['product.product'].create({
            'name': 'unavailable_product',
            'type': 'product',
            'allow_out_of_stock_order': False,
            'sale_ok': True,
            'website_published': True,
        })
        cls.partially_available_product = cls.env['product.product'].create({
            'name': 'partially_available_product',
            'type': 'product',
            'allow_out_of_stock_order': False,
            'sale_ok': True,
            'website_published': True,
        })
        user_admin = cls.env.ref('base.user_admin')
        order = cls.env['sale.order'].create({
            'partner_id': user_admin.partner_id.id,
=======
        cls.available_product = cls.env['product.product'].create({
            'name': 'available_product',
            'type': 'product',
            'allow_out_of_stock_order': False,
            'sale_ok': True,
            'website_published': True,
        })
        cls.unavailable_product = cls.env['product.product'].create({
            'name': 'unavailable_product',
            'type': 'product',
            'allow_out_of_stock_order': False,
            'sale_ok': True,
            'website_published': True,
        })
        cls.partially_available_product = cls.env['product.product'].create({
            'name': 'partially_available_product',
            'type': 'product',
            'allow_out_of_stock_order': False,
            'sale_ok': True,
            'website_published': True,
        })
        cls.order = cls.env['sale.order'].create({
            'partner_id': cls.partner_portal.id,
>>>>>>> a9c4681b82ff751e48e97e68ac8a33e1192e7cae
            'state': 'sale',
            'order_line': [
                Command.create({
                    'product_id': cls.available_product.id,
                    'product_uom_qty': 1,
                }),
                Command.create({
                    'product_id': cls.unavailable_product.id,
                    'product_uom_qty': 1,
                }),
                Command.create({
                    'product_id': cls.partially_available_product.id,
                    'product_uom_qty': 2,
                })
            ]
        })
        cls.order.message_subscribe(cls.partner_portal.ids)

        cls._add_product_qty_to_wh(cls.available_product.id, 10, 8)
        cls._add_product_qty_to_wh(cls.partially_available_product.id, 1.0, 8)

    def test_website_sale_stock_reorder_from_portal_stock(self):
        self.start_tour(
            "/", 'website_sale_stock_reorder_from_portal', login=self.user_portal.login,
        )

    def test_website_sale_stock_reorder_cart_change(self):
        """Ensure cart remains unchanged when attempting a reorder."""
        cart = self.env['sale.order'].create({
            'partner_id': self.partner_portal.id,
            'website_id': self.website.id,
            'order_line': [Command.create({
                'product_id': self.unavailable_product.id,
                'product_uom_qty': 5.0,
            })],
        })
        session = self.authenticate(self.user_portal.login, self.user_portal.login)
        session['sale_order_id'] = cart.id
        root.session_store.save(session)
        rpc_request = {'jsonrpc': '2.0', 'method': 'call', 'id': str(uuid4()), 'params': {
            'order_id': self.order.id,
            'access_token': self.order._portal_ensure_token(),
        }}
        res = self.url_open(
            '/my/orders/reorder_modal_content',
            data=json.dumps(rpc_request).encode(),
            headers={'Content-Type': 'application/json'},
            timeout=None,
        ).json().get('result', {})
        combination_info = next(
            product_info['combinationInfo'] for product_info in res['products']
            if product_info['combinationInfo']['product_id'] == self.unavailable_product.id
        )
        self.assertEqual(
            combination_info['cart_qty'], 5.0,
            "Combination info retrieved via RPC should be correct.",
        )
        self.assertEqual(
            cart.partner_id, self.partner_portal,
            "Customer should remain unchanged on cart.",
        )
