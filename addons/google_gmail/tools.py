def get_iap_error_message(env, error):
    errors = {
        "not_configured": env._("service offline try again later"),
        "no_subscription": env._("you don't have an active subscription"),
    }
    return env._('An error occurred: %s.', errors.get(error, error))
