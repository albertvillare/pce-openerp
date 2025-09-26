# Part of Odoo. See LICENSE file for full copyright and licensing details.

import logging
import requests

from requests.exceptions import (
    ConnectionError,
    HTTPError,
    JSONDecodeError,
    RequestException,
    Timeout,
)
from odoo import _
from odoo.exceptions import UserError

_logger = logging.getLogger(__name__)


def _get_timeout(env):
    return int(env['ir.config_parameter'].sudo().get_param('pos_dpo.request_timeout', 35))


def _get_dpo_base_url(payment_method, is_token=False):
    host = (payment_method.dpo_test_mode and 'api-dev.network.global') or 'api.network.global'

    if is_token:
        return f'https://{host}/v1'
    return f'https://{host}/ngenius-webapi/payments/push/v1/tid:{payment_method.dpo_tid}/mid:{payment_method.dpo_mid}'


def _dpo_headers(token, payment_method):
    header_key = payment_method.env['ir.config_parameter'].sudo().get_param('pos_dpo.header_key', 'Chain-ID')
    return {'Authorization': f'Bearer {token}', header_key: payment_method.dpo_header_value}


def refresh_dpo_token(payment_method):
    session = requests.Session()
    auth = requests.auth.HTTPBasicAuth(payment_method.dpo_client_id, payment_method.dpo_client_secret)
    url = f"{_get_dpo_base_url(payment_method, True)}/tokenkc/generate"

    try:
        response = session.get(url, auth=auth, timeout=_get_timeout(payment_method.env))
        response.raise_for_status()
        access_token = response.json().get('access_token')

        if not access_token:
            raise UserError(_('Unable to retrieve DPO bearer token: check Client ID and Client Secret.'))

        payment_method.dpo_bearer_token = access_token
        return _dpo_headers(access_token, payment_method)

    except (ConnectionError, HTTPError, JSONDecodeError, RequestException, Timeout) as error:
        _logger.exception('DPO token generation failed.')
        raise UserError(_handle_dpo_exception(error).get('errorMessage'))


def execute_dpo_api_request(payment_method, payload, endpoint, action):
    session = requests.Session()
    mode = "Test" if payment_method.dpo_test_mode else "Production"
    session.headers.update(_dpo_headers(payment_method.dpo_bearer_token, payment_method))
    url = f'{_get_dpo_base_url(payment_method)}/{endpoint}'

    def send_request():
        return session.request(action, url, json=payload, timeout=_get_timeout(payment_method.env))

    try:
        _logger.info('Sending request to %s | Mode: %s | Timeout: %s | Headers: %s', url, mode, _get_timeout(payment_method.env), list(session.headers.keys()))
        response = send_request()
        data = response.json()

        # Refresh Token and Retry the request if the token is expired (999912) or invalid (999913)
        if data.get('error_code') in ('999912', '999913'):
            _logger.info('Token expired or invalid — refreshing token...')
            session.headers.update(refresh_dpo_token(payment_method))
            response = send_request()
            data = response.json()

        response.raise_for_status()
        return data

    except (ConnectionError, HTTPError, JSONDecodeError, RequestException, Timeout) as error:
        _logger.exception('DPO API request failed.')
        return _handle_dpo_exception(error)


def _handle_dpo_exception(error):
    if isinstance(error, HTTPError):
        error_message = str(error)
        if error.response is not None:
            try:
                error_json = error.response.json()
                error_message = error_json.get('errorMessage') or error_json.get('error_description') or error.response.text
            except ValueError:
                error_message = error.response.text
        return {'errorMessage': error_message}

    if isinstance(error, JSONDecodeError):
        return {'errorMessage': _('Invalid response from DPO. Please try again later.')}

    if isinstance(error, Timeout):
        return {'errorMessage': _('DPO request timed out.')}

    if isinstance(error, ConnectionError | RequestException):
        return {'errorMessage': _('Could not connect to DPO API. Please check your internet connection.')}

    return {'errorMessage': _('An unexpected error occurred while communicating with DPO.')}
