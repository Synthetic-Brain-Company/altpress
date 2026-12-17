# Security

## Reporting a problem

Please don't open a public issue for a security problem.

Report it privately on GitHub: open the **Security** tab of this repo and choose **Report a vulnerability**. **(proposed)** If you can't use GitHub, an email address for reports will be listed here once it exists.

Tell us:

- which AltPress version and which part (dashboard, reader site, API, MCP, an agent, the setup or update command),
- what someone could do with the problem,
- the steps to show it, if you have them.

Please test only on an AltPress site you run yourself. Never on someone else's site, and never with real subscriber data.

## What happens next

**(proposed times)**

- We reply within 3 working days to say we have it.
- We tell you what we plan to do within 10 working days.
- We fix it in a private branch, release the fix, and then publish a GitHub security advisory so owners know to run `altpress update`.
- We credit you in the advisory if you want us to.

Please give us a fair chance to fix the problem before you talk about it in public.

## Things worth reporting

- a way to publish, send or delete without a person's approval,
- an agent key or MCP token doing more than its scopes allow,
- a way to read stored keys, Resend IDs or subscriber emails without permission,
- a way around double opt-in or unsubscribe,
- a reader's IP address or a cookie being stored when it should not be,
- scripts running on a reader page from a post or an embed,
- a forged webhook being accepted.

How AltPress is built to stop these is in [docs/SECURITY.md](docs/SECURITY.md).

## Supported versions

**(proposed)** The newest release gets security fixes. Once 1.0 is out, the newest minor version of the previous major version also gets them for 6 months.
