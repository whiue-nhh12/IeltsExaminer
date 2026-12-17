import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/Navbar";

export const metadata: Metadata = {
  title: "SPEAKLAB — IELTS Speaking Studio & IPA Grader",
  description:
    "Phòng luyện thi IELTS Speaking 3 Part chuẩn giám khảo với chấm điểm 4 tiêu chí, soi âm vị IPA và kế hoạch nâng band.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body className="min-h-screen antialiased selection:bg-coral-500 selection:text-white">
        <Navbar />
        {children}
      </body>
    </html>
  );
}
