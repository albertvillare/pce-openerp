# Part of Odoo. See LICENSE file for full copyright and licensing details.


{
    'name': 'POS Discount Restaurant',
    'version': '1.0',
    'category': 'Sales/Point of Sale',
    'summary': 'Link module between pos_discount and pos_restaurant',
    'description': """
This module adapts the behavior of the PoS when the pos_discount and pos_restaurant are installed.
""",
    'depends': ['pos_discount', 'pos_restaurant'],
    'auto_install': True,
    'installable': True,
    'assets': {
        'point_of_sale._assets_pos': [
            'pos_discount_restaurant/static/src/**/*',
        ],
        'web.assets_unit_tests': [
            'pos_discount_restaurant/static/tests/unit/**/*'
        ],
        'web.assets_tests': [
            'pos_discount_restaurant/static/tests/tours/**/*',
        ],
    },
    'author': 'Odoo S.A.',
    'license': 'LGPL-3',
}
