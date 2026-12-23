const OBJECT_KIND = /\/object\/(?:public|authenticated|sign)\//;

// A QR is shown through a signed link: match the object it opens, not the changing token
export function signedLinkTo(reference: string): RegExp {
  return new RegExp(`/object/sign/${reference.split(OBJECT_KIND)[1]}\\?token=`);
}

// The reference the database stores for the image a signed link opens
export function referenceOf(link: string): string {
  return link.split('?')[0].replace('/object/sign/', '/object/authenticated/');
}
