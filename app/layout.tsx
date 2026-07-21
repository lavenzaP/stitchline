import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";

const baseMetadata: Metadata = {
  title: "스크린샷 이어붙이기 · 겹치는 부분 자동 제거 | Stitchline",
  description:
    "아이폰·갤럭시·PC 스크린샷의 겹치는 부분을 자동으로 제거하고 한 장의 긴 이미지로 합치세요. 업로드, 가입, 워터마크 없이 브라우저에서 무료로 처리합니다.",
  keywords: [
    "스크린샷 이어붙이기",
    "캡처 합치기",
    "사진 합치기 사이트",
    "긴 스크린샷 만들기",
    "아이폰 스크린샷 이어붙이기",
    "갤럭시 스크린샷 이어붙이기",
  ],
  authors: [{ name: "Dohun Lee", url: "https://github.com/lavenzaP" }],
  creator: "Dohun Lee",
  robots: { index: true, follow: true },
};

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = (requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:4173")
    .split(",")[0]
    .trim();
  const forwardedProtocol = requestHeaders.get("x-forwarded-proto")?.split(",")[0].trim();
  const protocol = forwardedProtocol ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  const origin = new URL(`${protocol}://${host}`);
  const image = new URL("/og.png", origin);

  return {
    ...baseMetadata,
    metadataBase: origin,
    alternates: { canonical: new URL("/", origin) },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      url: new URL("/", origin),
      title: "스크린샷 이어붙이기 | Stitchline",
      description: "겹치는 부분을 자동으로 지우고 여러 캡처를 한 장의 긴 이미지로 합칩니다.",
      images: [{ url: image, width: 1731, height: 909, alt: "Stitchline 스크린샷 이어붙이기" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "스크린샷 이어붙이기 | Stitchline",
      description: "사진 업로드 없이, 겹치는 부분은 자동으로 제거합니다.",
      images: [image],
    },
  };
}

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#f7f4ee",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
