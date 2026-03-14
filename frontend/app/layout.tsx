import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import BackgroundMusic from "./components/BackgroundMusic";
import Navbar from "./components/Navbar";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Magic Story World ✨",
  description: "Create beautiful AI-powered kids story books",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body
        suppressHydrationWarning={true}
        className={`${inter.variable} antialiased bg-gradient-to-br from-pink-100 via-purple-100 to-blue-100 min-h-screen`}
      >
        {/* ⭐ Animated Stars */}
        <div className="stars"></div>

        {/* 🧭 Navbar */}
        <Navbar />

        {/* 🎵 Background Music Component */}
        <BackgroundMusic />

        {children}
      </body>
    </html>
  );
}