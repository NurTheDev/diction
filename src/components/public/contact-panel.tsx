import { getTranslations } from "next-intl/server";
import { Facebook, MapPin, MessageCircle, Phone, Youtube } from "lucide-react";

/** Call, WhatsApp, directions and the map: the same on the contact page and the home page. */
export async function ContactPanel({ site }: { site: { phone: string; address: string; facebook: string; youtube: string } }) {
  const t = await getTranslations("pages");
  const place = encodeURIComponent(site.address);
  return (
    <div className="wrap contact-grid">
      <div className="contact-panel">
        <ul className="contact-actions">
          <li>
            <a href={`tel:${site.phone}`}>
              <span className="contact-icon"><Phone size={20} aria-hidden="true" /></span>
              <span><strong>{t("call")}</strong><small>{site.phone}</small></span>
            </a>
          </li>
          <li>
            <a href={`https://wa.me/88${site.phone}`}>
              <span className="contact-icon"><MessageCircle size={20} aria-hidden="true" /></span>
              <span><strong>WhatsApp</strong><small>{t("whatsappHint")}</small></span>
            </a>
          </li>
          <li>
            <a href={`https://www.google.com/maps/search/?api=1&query=${place}`}>
              <span className="contact-icon"><MapPin size={20} aria-hidden="true" /></span>
              <span><strong>{t("visit")}</strong><small>{site.address}</small></span>
            </a>
          </li>
        </ul>
        <div className="contact-social">
          <a href={site.facebook}>
            <Facebook size={17} aria-hidden="true" /> Facebook
          </a>
          <a href={site.youtube}>
            <Youtube size={17} aria-hidden="true" /> YouTube
          </a>
        </div>
      </div>
      <iframe
        className="contact-map"
        title={t("mapTitle")}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        src={`https://maps.google.com/maps?q=${place}&output=embed`}
      />
    </div>
  );
}
