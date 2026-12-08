/**
 * The site's texts promise that every account registers with "an institutional
 * email address of a university or similar institution". The consortium decided
 * against a .edu requirement, and most European universities are not on .edu
 * (ulisboa.pt, charite.de, tudelft.nl), so the rule is the other way round:
 * every domain counts as institutional except the well-known personal mail
 * providers below.
 */

// Providers with a domain per country (gmail.com, hotmail.com.tr, yahoo.co.uk,
// outlook.de): the provider's name followed by a generic or country ending.
const PERSONAL_PROVIDER_RE = new RegExp(
  '^(gmail|googlemail|hotmail|outlook|live|windowslive|msn|yahoo|ymail|rocketmail|aol|icloud|protonmail|gmx|yandex)'
  + '\\.(com|net|org|[a-z]{2}|(co|com)\\.[a-z]{2})$',
)

// Providers known by one fixed domain.
const PERSONAL_DOMAINS = new Set([
  'me.com', 'mac.com', 'proton.me', 'pm.me', 'tutanota.com', 'tuta.io', 'zoho.com', 'mail.com',
  'mail.ru', 'bk.ru', 'list.ru', 'inbox.ru', 'rambler.ru', 'ya.ru',
  'web.de', 't-online.de', 'freenet.de', 'libero.it', 'virgilio.it', 'orange.fr', 'free.fr',
  'laposte.net', 'wanadoo.fr', 'sfr.fr', 'sapo.pt', 'seznam.cz', 'wp.pl', 'o2.pl', 'interia.pl',
  'ziggo.nl', 'kpnmail.nl', 'telenet.be', 'skynet.be', 'bluewin.ch',
  'qq.com', '163.com', '126.com',
])

export function isPersonalEmail(email: string): boolean {
  const domain = email.slice(email.lastIndexOf('@') + 1).trim().toLowerCase()
  return PERSONAL_DOMAINS.has(domain) || PERSONAL_PROVIDER_RE.test(domain)
}
