"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { API_BASE } from "@/lib/api";
import { motion, AnimatePresence } from "framer-motion";
import FlashScreen from "../components/FlashScreen";

// ── THEME STYLES ─────────────────────────────────────────────────────────────
const THEME_STYLES: Record<string, { bg: string; accent: string; icon: string }> = {
  "Space": { bg: "from-indigo-600 to-blue-900", accent: "indigo-400", icon: "🚀" },
  "Castle": { bg: "from-amber-600 to-orange-800", accent: "amber-400", icon: "🏰" },
  "Forest": { bg: "from-green-600 to-emerald-900", accent: "green-400", icon: "🌳" },
  "Ocean": { bg: "from-blue-500 to-teal-700", accent: "blue-300", icon: "🌊" },
  "Default": { bg: "from-purple-600 to-indigo-700", accent: "purple-400", icon: "📖" }
};

export default function LibraryPage() {
  const [books, setBooks] = useState<any[]>([]);
  const router = useRouter();
  const [showFlash, setShowFlash] = useState(true);

  useEffect(() => {
    fetchBooks();
  }, []);

  const fetchBooks = async () => {
    try {
      const res = await fetch(`${API_BASE}/books`);
      const data = await res.json();
      setBooks(data || []);
    } catch (error) {
      console.error("Failed to fetch books");
    }
  };

  const handleRemoveBook = async (e: any, id: string) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this story? 😢")) return;
    try {
      const res = await fetch(`${API_BASE}/book/${id}`, { method: "DELETE" });
      if (res.ok) setBooks(books.filter((b) => b._id !== id));
    } catch (error) {
      console.error("Failed to delete book");
    }
  };

  // Group books by theme
  const groupedBooks = books.reduce((acc: any, book) => {
    const theme = book.theme || "General";
    if (!acc[theme]) acc[theme] = [];
    acc[theme].push(book);
    return acc;
  }, {});

  // Particle state to avoid hydration mismatch
  const [particles, setParticles] = useState<any[]>([]);

  useEffect(() => {
    // Generate particles ONLY on client
    const p = [...Array(15)].map((_, i) => ({
      id: i,
      left: `${Math.random() * 100}%`,
      top: `${Math.random() * 100}%`,
      duration: 3 + Math.random() * 2,
      delay: Math.random() * 5,
      emoji: ["⭐", "🌈", "✨", "🦋", "🫧"][Math.floor(Math.random() * 5)]
    }));
    setParticles(p);
  }, []);

  return (
    <div className="min-h-screen relative overflow-hidden bg-[#faf3e0]">
      <AnimatePresence>
        {showFlash && (
          <FlashScreen
            key="flash-library"
            emoji="📚"
            title="Kids World Library"
            tagline="Opening your magical collection... ✨"
            onDone={() => setShowFlash(false)}
            bgColor="radial-gradient(circle, #ff9a9e 0%, #fecfef 99%, #fecfef 100%)"
          />
        )}
      </AnimatePresence>

      <div className="min-h-screen p-6 pt-24 pb-32">
        {/* Title & Create Button */}
        <header className="text-center mb-10 md:mb-16 relative z-10">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="inline-block px-4"
          >
            <h1 className="text-4xl md:text-6xl font-black text-amber-900 mb-4 md:mb-6 drop-shadow-sm tracking-tighter leading-tight" style={{ fontFamily: "'Fredoka One', cursive" }}>
              KIDS WORLD LIBRARY 📚
            </h1>
            <div className="h-2 w-full bg-amber-400/30 rounded-full blur-sm"></div>
          </motion.div>

          <div className="mt-6 md:mt-8">
            <button
              onClick={() => router.push("/upload")}
              className="px-6 py-3 md:px-10 md:py-4 bg-gradient-to-r from-pink-500 to-rose-600 text-lg md:text-2xl font-black rounded-full shadow-2xl hover:scale-110 active:scale-95 transition-all duration-300 flex items-center gap-3 mx-auto"
            >
              ✨ Create Magic Story
            </button>
          </div>
        </header>

        <div className="max-w-7xl mx-auto space-y-16 md:space-y-24 px-2 md:px-0">
          {books.length === 0 ? (
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="text-center bg-white/60 p-10 md:p-16 rounded-[3rem] border-4 md:border-8 border-dashed border-amber-200 max-w-2xl mx-auto m-4"
            >
              <span className="text-6xl md:text-8xl mb-6 md:mb-8 block">🏰</span>
              <h3 className="text-2xl md:text-3xl font-black text-amber-900 mb-4">Your castle is empty!</h3>
              <p className="text-lg md:text-xl text-amber-700 font-bold italic">Start creating magical books to fill your shelves.</p>
            </motion.div>
          ) : (
            Object.entries(groupedBooks).map(([theme, themeBooks]: any) => {
              const style = THEME_STYLES[theme] || THEME_STYLES["Default"];
              return (
                <section key={theme} className="relative">
                  {/* Shelf Label */}
                  <div className="flex items-center gap-3 mb-6 px-4 md:px-0">
                    <span className="text-3xl md:text-4xl">{style.icon}</span>
                    <h2 className="text-xl md:text-3xl font-black text-amber-900 uppercase tracking-tight" style={{ fontFamily: "'Fredoka One', cursive" }}>
                      {theme} Adventures
                    </h2>
                    <div className="flex-1 h-px bg-amber-200 ml-4 hidden md:block"></div>
                  </div>

                  {/* Bookshelf Row */}
                  <div className="relative group/shelf">
                    {/* The Wood Shelf Effect */}
                    <div className="absolute -bottom-4 md:-bottom-6 left-0 right-0 h-8 md:h-10 bg-[#8B4513] rounded-xl shadow-2xl border-b-4 md:border-b-8 border-[#5D2E0B] z-0">
                      <div className="absolute inset-0 opacity-20 bg-[url('https://www.transparenttextures.com/patterns/wood-pattern.png')]"></div>
                    </div>

                    <div className="flex flex-wrap justify-center md:justify-start gap-6 md:gap-8 px-2 md:px-4 relative z-10 pb-8 md:pb-0">
                      {themeBooks.map((book: any, idx: number) => (
                        <motion.div
                          key={book._id}
                          initial={{ x: -20, opacity: 0 }}
                          animate={{ x: 0, opacity: 1 }}
                          transition={{ delay: idx * 0.1 }}
                          whileHover={{ y: -20, rotateY: -10, scale: 1.05 }}
                          style={{ perspective: "1000px" }}
                          onClick={() => router.push(`/book/${book._id}`)}
                          className="w-36 h-52 md:w-44 md:h-64 cursor-pointer relative group"
                        >
                          <div className={`w-full h-full rounded-tr-2xl md:rounded-tr-3xl rounded-br-2xl md:rounded-br-3xl bg-gradient-to-br ${style.bg} shadow-2xl overflow-hidden border-l-[8px] md:border-l-[12px] border-white/20 flex flex-col items-center justify-between p-3 md:p-4 text-white ring-4 ring-white/10`}>
                            {/* Texture overlay */}
                            <div className="absolute inset-0 opacity-10 pointer-events-none bg-[url('https://www.transparenttextures.com/patterns/paper-fibers.png')]"></div>

                            {/* Delete Button */}
                            <button
                              onClick={(e) => handleRemoveBook(e, book._id)}
                              className="absolute top-2 right-2 z-30 w-8 h-8 bg-red-500 hover:bg-red-600 rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-all shadow-md active:scale-90"
                            >
                              ✕
                            </button>

                            {/* Book Content */}
                            <div className="mt-2 md:mt-4 text-5xl md:text-6xl drop-shadow-lg group-hover:animate-bounce">
                              {book.generated_pages?.[0]?.image_url ? (
                                <img src={book.generated_pages[0].image_url} className="w-16 h-16 md:w-20 md:h-20 object-cover rounded-xl border-2 border-white/50 shadow-inner" alt="Cover" />
                              ) : (
                                <span>{style.icon}</span>
                              )}
                            </div>

                            <div className="text-center w-full mt-2 md:mt-4">
                              <h4 className="text-[10px] md:text-[11px] font-black uppercase leading-[1.1] tracking-tighter line-clamp-3 mb-1 md:mb-2 px-1">
                                {book.title || "Magic Story"}
                              </h4>
                              <div className="w-6 md:w-8 h-1 bg-white/40 rounded-full mx-auto"></div>
                            </div>

                            <div className="w-full text-[8px] md:text-[9px] font-bold text-white/50 text-center mt-auto uppercase tracking-widest italic px-1">
                              By AI Wizard
                            </div>
                          </div>

                          {/* Shelf Shadow */}
                          <div className="absolute -bottom-4 left-4 right-4 h-4 bg-black/20 blur-md rounded-full -z-10"></div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                </section>
              );
            })
          )}
        </div>
      </div>

      {/* Magical Background Particles */}
      <div className="fixed inset-0 pointer-events-none z-0 opacity-30">
        {particles.map((p) => (
          <motion.div
            key={p.id}
            animate={{
              y: [0, -20, 0],
              opacity: [0.2, 0.5, 0.2]
            }}
            transition={{
              duration: p.duration,
              repeat: Infinity,
              delay: p.delay
            }}
            className="absolute text-5xl"
            style={{
              left: p.left,
              top: p.top
            }}
          >
            {p.emoji}
          </motion.div>
        ))}
      </div>
    </div>
  );
}