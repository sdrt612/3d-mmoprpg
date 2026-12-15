import type { Metadata } from 'next';
import { Cinzel, Noto_Serif_SC, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const cinzel = Cinzel({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-cinzel',
  display: 'swap',
});

const notoSerifSC = Noto_Serif_SC({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-noto-serif-sc',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: '暗黑纪元：裂隙编年史 | 3D 暗黑动作 MMORPG',
  description:
    '使用 Three.js 打造的 3D 暗黑破坏神2风格动作 MMORPG，包含多职业、技能树、套装装备、多幕史诗剧情、秘境地下城与装备交易系统。',
  openGraph: {
    title: '暗黑纪元：裂隙编年史 | 3D 暗黑动作 MMORPG',
    description:
      '多职业、技能树、绿色套装、多幕史诗剧情、秘境地下城与全服装备交易系统。',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: '暗黑纪元：裂隙编年史 | 3D 暗黑动作 MMORPG',
    description:
      '多职业、技能树、绿色套装、多幕史诗剧情、秘境地下城与全服装备交易系统。',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="zh-CN"
      className={`${cinzel.variable} ${notoSerifSC.variable} ${jetbrainsMono.variable} dark`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#090707] text-[#e8dcc4] antialiased overflow-hidden select-none"
        style={{ fontFamily: 'var(--font-noto-serif-sc), serif' }}
      >
        {children}
      </body>
    </html>
  );
}
