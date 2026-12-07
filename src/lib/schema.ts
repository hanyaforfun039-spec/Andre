/* =============================================================================
   jaecoo-base · SCHEMA (JSON-LD)
   Builder structured data. Output objek polos -> di-serialize SEOHead.
   Properti undefined otomatis dibuang oleh JSON.stringify.
   Target valid di Google Rich Results Test.
   ============================================================================ */
import type { Car, CarFaq, SiteConfig } from './types';
import { getLineup, getLineupBerharga, hargaMulai, hargaTertinggi, merek } from './cars';

function abs(path: string, base: string): string {
  try {
    return new URL(path, base).href;
  } catch {
    return path;
  }
}

/** Logo brand (SVG/webp di Supabase Storage) — sama untuk semua klien JAECOO. */
const BRAND_LOGO =
  'https://yvbpnlbwaundqhyrvdwg.supabase.co/storage/v1/object/public/Faiz/grey-logo.webp';

/** Provinsi cakupan untuk sinyal "+area" (di luar kota di serviceAreas). */
const PROVINCE = 'Jawa Tengah';

/** Daftar areaServed: tiap kota (City) + provinsi (AdministrativeArea). */
function areaServedList(site: SiteConfig) {
  return [
    ...site.serviceAreas.map((a) => ({ '@type': 'City', name: a })),
    { '@type': 'AdministrativeArea', name: PROVINCE },
  ];
}

/* ---- Jam buka: "Senin - Sabtu" -> DayOfWeek schema.org -------------------
   openingHoursSpecification.dayOfWeek HANYA menerima nama hari dalam bahasa
   Inggris (atau URL schema.org-nya). Sebelum ini nilai mentah dari config
   ("Senin - Sabtu", "Minggu") dikirim apa adanya, jadi Google membaca jam
   bukanya sebagai nilai tak dikenal dan praktis mengabaikannya — padahal
   jam buka adalah salah satu sinyal yang dipakai hasil pencarian lokal. */
const HARI_URUT = [
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
] as const;

const HARI_ID: Record<string, string> = {
  senin: 'Monday', selasa: 'Tuesday', rabu: 'Wednesday', kamis: 'Thursday',
  jumat: 'Friday', "jum'at": 'Friday', sabtu: 'Saturday', minggu: 'Sunday',
  ahad: 'Sunday',
};

function hariKeSchema(teks: string): string[] {
  const bersih = teks.toLowerCase().replace(/\s+/g, ' ').trim();
  /* Rentang: "senin - sabtu" -> Monday..Saturday menurut urutan HARI_URUT. */
  const rentang = bersih.split(/\s*(?:-|–|s\/d|sampai|hingga)\s*/);
  if (rentang.length === 2) {
    const a = HARI_ID[rentang[0]];
    const b = HARI_ID[rentang[1]];
    if (a && b) {
      const i = HARI_URUT.indexOf(a as (typeof HARI_URUT)[number]);
      const j = HARI_URUT.indexOf(b as (typeof HARI_URUT)[number]);
      if (i !== -1 && j !== -1) {
        return i <= j
          ? HARI_URUT.slice(i, j + 1) as unknown as string[]
          : [...HARI_URUT.slice(i), ...HARI_URUT.slice(0, j + 1)];
      }
    }
  }
  /* Daftar: "senin, rabu, jumat" atau satu hari tunggal. */
  const daftar = bersih.split(/\s*(?:,|dan|&)\s*/).map((d) => HARI_ID[d]).filter(Boolean);
  /* Tidak terbaca -> JANGAN kirim tebakan; lebih baik field-nya tidak ada. */
  return daftar as string[];
}

/** priceRange dari harga mobil yang benar-benar ada, bukan angka hafalan. */
function priceRange(site: SiteConfig): string | undefined {
  const angka = getLineupBerharga(site)
    .flatMap((c) => [hargaMulai(c), hargaTertinggi(c)])
    .filter((n): n is number => typeof n === 'number' && n > 0);
  if (!angka.length) return undefined;
  const rp = (n: number) => 'Rp ' + n.toLocaleString('id-ID');
  return `${rp(Math.min(...angka))} - ${rp(Math.max(...angka))}`;
}

/** Merek yang sungguh ada di lineup situs ini (OMODA, JAECOO, atau keduanya). */
function merekLineup(site: SiteConfig): string[] {
  return [...new Set(getLineup(site).map(merek))];
}

/** Katalog penawaran per merek — nama model diambil dari data, bukan ditulis ulang. */
function offerCatalog(site: SiteConfig) {
  const per = new Map<string, string[]>();
  for (const c of getLineup(site)) {
    const m = merek(c);
    per.set(m, [...(per.get(m) ?? []), c.nama]);
  }
  return [...per.entries()];
}

/** @id stabil untuk entitas dealer — dirujuk Product/Offer & Person. */
export function dealerId(baseUrl: string): string {
  return new URL('#dealer', baseUrl).href;
}

/** AutoDealer / LocalBusiness — dipakai di semua halaman. */
export function autoDealerSchema(site: SiteConfig, baseUrl: string) {
  const merekAda = merekLineup(site);
  const katalog = offerCatalog(site);
  return {
    '@context': 'https://schema.org',
    '@type': 'AutoDealer',
    /* @id stabil supaya Product, Offer, dan Person di halaman lain merujuk
       entitas dealer YANG SAMA, bukan memperkenalkan dealer baru tiap halaman. */
    '@id': dealerId(baseUrl),
    name: site.dealerName,
    alternateName: site.brand,
    description: site.positioning,
    url: baseUrl,
    telephone: `+${site.whatsapp.replace(/[^0-9]/g, '')}`,
    email: site.email,
    image: abs(site.seo.ogImage, baseUrl),
    logo: BRAND_LOGO,
    hasMap: site.mapUrl,
    address: {
      '@type': 'PostalAddress',
      streetAddress: site.address.street,
      addressLocality: site.address.locality,
      addressRegion: site.address.region,
      postalCode: site.address.postalCode,
      addressCountry: site.address.country,
    },
    geo: site.geo
      ? { '@type': 'GeoCoordinates', latitude: site.geo.lat, longitude: site.geo.lng }
      : undefined,
    areaServed: areaServedList(site),
    openingHoursSpecification: site.openingHours
      .map((h) => {
        const hari = hariKeSchema(h.hari);
        /* Hari tak terbaca -> buang entrinya. Mengirim "Senin - Sabtu" apa
           adanya membuat seluruh spesifikasi jam buka tidak terpakai. */
        if (!hari.length) return undefined;
        return {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: hari,
          opens: h.buka,
          closes: h.tutup,
        };
      })
      .filter(Boolean),
    /* Showroom ini membawa dua merek. Mengirim hanya 'JAECOO' membuang sinyal
       OMODA sepenuhnya — diambil dari lineup, jadi ikut benar kalau lineupnya
       berubah. */
    brand: merekAda.map((m) => ({ '@type': 'Brand', name: m })),
    priceRange: priceRange(site),
    currenciesAccepted: 'IDR',
    paymentAccepted: 'Tunai, Kredit (leasing), Tukar tambah',
    hasOfferCatalog: katalog.map(([m, model]) => ({
      '@type': 'OfferCatalog',
      name: `Lineup ${m} ${site.address.locality}`,
      itemListElement: model.map((nama) => ({
        '@type': 'Offer',
        itemOffered: { '@type': 'Car', name: nama, brand: { '@type': 'Brand', name: m } },
      })),
    })),
    /* Orang yang benar-benar melayani, dengan nama. Inilah satu hal yang
       TIDAK bisa diduplikasi dari domain saudaranya. */
    employee: personSchema(site, baseUrl),
    sameAs: site.social ? Object.values(site.social).filter(Boolean) : undefined,
  };
}

/** Person — konsultan penjualan yang menangani situs ini. */
export function personSchema(site: SiteConfig, baseUrl: string) {
  return {
    '@type': 'Person',
    '@id': new URL('#konsultan', baseUrl).href,
    name: site.salesName,
    jobTitle: site.salesTitle,
    telephone: `+${site.whatsapp.replace(/[^0-9]/g, '')}`,
    email: site.email,
    worksFor: { '@type': 'AutoDealer', '@id': dealerId(baseUrl), name: site.dealerName },
    areaServed: areaServedList(site),
    knowsLanguage: ['id', 'jv'],
    sameAs: site.social ? Object.values(site.social).filter(Boolean) : undefined,
  };
}

/** Product + offers — halaman detail mobil.
   `additionalProperty` opsional (Web2 hybrid): jenis bahan bakar & jarak tempuh. */
export function productSchema(
  car: Car,
  site: SiteConfig,
  pageUrl: string,
  baseUrl: string,
  additionalProperty?: { name: string; value: string }[],
) {
  const low = hargaMulai(car);
  const high = hargaTertinggi(car);
  /* Model yang harganya belum keluar TIDAK boleh mengirim `offers`: Google
     menandai offers tanpa `price` sebagai error data terstruktur. */
  const berharga = low !== null && high !== null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: car.nama,
    description: car.tagline,
    category: car.kategori,
    brand: { '@type': 'Brand', name: merek(car) },
    image: [
      /^https?:\/\//.test(car.foto.hero.src)
        ? car.foto.hero.src
        : abs(
            /* Foto di public/ ditulis dgn "/" di depan; sisanya aset src/. */
            car.foto.hero.src.startsWith('/') ? car.foto.hero.src : `/img/cars/${car.foto.hero.src}`,
            baseUrl,
          ),
    ],
    url: pageUrl,
    additionalProperty:
      additionalProperty && additionalProperty.length
        ? additionalProperty.map((p) => ({ '@type': 'PropertyValue', name: p.name, value: p.value }))
        : undefined,
    offers: berharga
      ? {
          '@type': 'AggregateOffer',
          priceCurrency: 'IDR',
          lowPrice: low,
          highPrice: high,
          offerCount: car.varian.length,
          availability:
            car.status === 'pre-order'
              ? 'https://schema.org/PreOrder'
              : 'https://schema.org/InStock',
          areaServed: areaServedList(site),
          seller: { '@type': 'AutoDealer', name: site.dealerName },
        }
      : undefined,
  };
}

/** Organization — identitas brand di beranda. */
export function organizationSchema(site: SiteConfig, baseUrl: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.brand,
    url: baseUrl,
    logo: BRAND_LOGO,
    sameAs: site.social ? Object.values(site.social).filter(Boolean) : undefined,
  };
}

/** WebSite — entitas situs di beranda. */
export function webSiteSchema(site: SiteConfig, baseUrl: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: site.brand,
    url: baseUrl,
    inLanguage: 'id-ID',
  };
}

/** FAQPage — halaman yang memuat FAQ. */
export function faqPageSchema(faqs: CarFaq[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

/** BreadcrumbList — navigasi remah. */
export function breadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}
