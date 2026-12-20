/**
 * Cloudflare: where the site is deployed.
 *
 * The site is the plain files in dist/, served as static assets. There is no
 * server code. Deploy with "npm run deploy" (see README.md, "Deploy").
 *
 * Read by the Cloudflare CLI (`cf deploy dist`). The fields are described at
 * https://developers.cloudflare.com/cf/projects/cloudflare-config/
 */
export default {
  worker: {
    /** The name of the project in the Cloudflare dashboard (Workers & Pages). */
    name: 'hadel-portfolio',
    compatibilityDate: '2026-12-01',
    /**
     * The addresses of the site. The domain is a zone in the same Cloudflare
     * account; a deploy creates the DNS record and certificate of each name.
     */
    domains: ['hadelberawi.com', 'www.hadelberawi.com'],
    /** No second address on workers.dev, and no preview addresses. */
    workersDev: false,
    previewUrls: false,
  },
};
