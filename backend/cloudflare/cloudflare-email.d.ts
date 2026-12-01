// The one piece of Cloudflare's built-in email module the Worker uses, declared here so the project
// type-checks without Cloudflare's whole type package.
declare module "cloudflare:email" {
  export class EmailMessage {
    constructor(from: string, to: string, raw: string);
    readonly from: string;
    readonly to: string;
  }
}
