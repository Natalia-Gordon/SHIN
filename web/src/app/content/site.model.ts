export interface SiteLink {
  label: string;
  path?: string;
  href?: string;
  external?: boolean;
  children?: SiteLink[];
}

export interface SitePage {
  id: number;
  title: string;
  slug: string;
  path: string;
  parentId: number;
  date: string;
  showDate: boolean;
  html: string;
  text: string;
}

export interface FooterColumn {
  title: string;
  links: SiteLink[];
}

export interface SiteConfig {
  /** Google Apps Script web app URL that receives contact messages. Empty while not configured. */
  contactFormEndpoint: string;
  /** reCAPTCHA Enterprise site key (public). Empty while not configured. */
  recaptchaSiteKey: string;
}

export interface SiteData {
  pages: SitePage[];
  nav: SiteLink[];
  footer: FooterColumn[];
}
