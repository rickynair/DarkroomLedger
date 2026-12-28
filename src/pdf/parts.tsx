import { Text, View, Image } from "@react-pdf/renderer";
import { PDF_FOOTER } from "@/lib/brand";
import { s, TONES } from "./styles";
import type { PdfBusiness } from "./types";

export const Pill = ({ tone, children }: { tone: keyof typeof TONES; children: string }) => (
  <Text style={[s.pill, TONES[tone]]}>{children}</Text>
);

/** Logo (or the business name) with contact lines on the left; document title and number on the right. */
export function Header({ biz, title, number, pill }: { biz: PdfBusiness; title: string; number: string; pill?: { tone: keyof typeof TONES; text: string } | null }) {
  const logoOk = !!biz.logo_data && /^data:image\/(png|jpe?g);base64,/i.test(biz.logo_data);
  return (
    <View style={s.head}>
      <View style={{ flex: 1, paddingRight: 24 }}>
        {logoOk && (
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image src={biz.logo_data!} style={{ width: biz.logo_w ?? 48, height: biz.logo_h ?? 48, marginBottom: 12 }} />
        )}
        <Text style={logoOk ? s.bizNameUnderLogo : s.bizName}>{biz.name || "Your Business"}</Text>
        {!!biz.registration_no?.trim() && <Text style={s.small}>SSM: {biz.registration_no.trim()}</Text>}
        {!!biz.address && <Text style={s.small}>{biz.address}</Text>}
        {!!biz.phone && <Text style={s.small}>{biz.phone}</Text>}
        {!!biz.email && <Text style={s.small}>{biz.email}</Text>}
      </View>
      <View style={{ width: 200, alignItems: "flex-end" }}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.number}>{number}</Text>
        {pill && <View style={{ marginTop: 8 }}><Pill tone={pill.tone}>{pill.text}</Pill></View>}
      </View>
    </View>
  );
}

export const Footer = () => (
  <View style={s.footer} fixed>
    <Text>{PDF_FOOTER}</Text>
    <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
  </View>
);
