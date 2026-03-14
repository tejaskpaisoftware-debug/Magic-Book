import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { API_BASE } from "@/lib/api";

interface BookReaderProps {
    title: string;
    pages: any[];
    onSave?: () => void;
}

export default function BookReader({ title, pages, onSave }: BookReaderProps) {
    const [currentPage, setCurrentPage] = useState(-1); // -1 = Closed Cover, 0 = Page 1/2, etc.
    const [isFlipping, setIsFlipping] = useState(false);
    const [direction, setDirection] = useState(1); // 1 = Forward, -1 = Backward

    const totalSpreads = pages.length;

    const handleNext = () => {
        if (isFlipping) return;
        if (currentPage < totalSpreads - 1) {
            setDirection(1);
            setIsFlipping(true);
            setTimeout(() => {
                setCurrentPage(curr => curr + 1);
                setIsFlipping(false);
            }, 600);
        }
    };

    const handlePrev = () => {
        if (isFlipping) return;
        if (currentPage >= 0) {
            setDirection(-1);
            setIsFlipping(true);
            setTimeout(() => {
                setCurrentPage(curr => curr - 1);
                setIsFlipping(false);
            }, 600);
        }
    };

    return (
        <div className="flex flex-col items-center justify-center w-full h-full perspective-[2000px]">
            {/* The Book Container */}
            <div className="relative w-[90vw] md:w-[800px] h-[60vh] md:h-[500px] transition-transform duration-1000">

                {/* 1. COVER (CLOSED) */}
                <AnimatePresence>
                    {currentPage === -1 && (
                        <motion.div
                            initial={false}
                            exit={{ rotateY: -160, transition: { duration: 0.8, ease: "easeInOut" } }}
                            className="absolute inset-0 z-50 origin-left"
                            style={{ transformStyle: "preserve-3d" }}
                        >
                            <div className="absolute inset-0 bg-gradient-to-br from-purple-700 to-indigo-900 rounded-r-3xl shadow-2xl flex flex-col items-center justify-center border-l-[15px] border-white/20 backface-hidden ring-4 ring-purple-500/30">
                                <div className="text-8xl mb-6 drop-shadow-lg">📖</div>
                                <h2 className="text-4xl font-black text-white uppercase tracking-tighter text-center px-10 drop-shadow-md">
                                    {title}
                                </h2>
                                <div className="mt-8 px-8 py-3 bg-yellow-400 text-purple-900 rounded-full font-black text-xl shadow-lg animate-pulse cursor-pointer"
                                    onClick={handleNext}>
                                    🌟 OPEN MAGIC
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* 2. OPEN PAGES */}
                <div className={`absolute inset-0 flex bg-white shadow-2xl rounded-2xl overflow-hidden border-[10px] border-white transition-opacity duration-500 ${currentPage === -1 ? 'opacity-0' : 'opacity-100'}`}>

                    {/* Spine Shadow */}
                    <div className="absolute left-1/2 top-0 bottom-0 w-8 -ml-4 bg-gradient-to-r from-black/10 via-transparent to-black/10 z-10 pointer-events-none"></div>

                    {/* Left Page (Content) */}
                    <div className="w-1/2 h-full bg-gray-50 border-r border-gray-100 p-6 flex items-center justify-center relative">
                        <AnimatePresence mode="wait">
                            <motion.div
                                key={currentPage}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="w-full h-full"
                            >
                                {pages[currentPage] && (
                                    <img
                                        src={pages[currentPage].image_url ? (pages[currentPage].image_url.startsWith('http') ? pages[currentPage].image_url : `${API_BASE}${pages[currentPage].image_url}`) : ''}
                                        className="w-full h-full object-cover rounded-xl shadow-inner border-2 border-white"
                                        alt="Story"
                                    />
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>

                    {/* Right Page (Text) */}
                    <div className="w-1/2 h-full bg-white p-8 flex flex-col justify-center relative">
                        <AnimatePresence mode="wait">
                            <motion.div
                                key={currentPage}
                                initial={{ x: 20, opacity: 0 }}
                                animate={{ x: 0, opacity: 1 }}
                                exit={{ x: -20, opacity: 0 }}
                                className="space-y-4"
                            >
                                <p className="text-xl md:text-2xl font-medium leading-relaxed text-purple-900 font-serif italic">
                                    {pages[currentPage]?.text || "End of the story! ✨"}
                                </p>
                            </motion.div>
                        </AnimatePresence>
                    </div>

                    {/* Flipping Page Overlay (The Animation Piece) */}
                    {isFlipping && (
                        <motion.div
                            initial={{ rotateY: direction === 1 ? 0 : -180 }}
                            animate={{ rotateY: direction === 1 ? -180 : 0 }}
                            transition={{ duration: 0.6, ease: "easeInOut" }}
                            className="absolute top-0 bottom-0 left-1/2 w-1/2 z-30 origin-left"
                            style={{ transformStyle: "preserve-3d" }}
                        >
                            {/* Front of flipping page (Current page) */}
                            <div className="absolute inset-0 bg-white backface-hidden border-l border-gray-100 shadow-2xl p-4">
                                <div className="w-full h-full bg-gray-100 opacity-50 rounded-xl"></div>
                            </div>
                            {/* Back of flipping page (Next page) */}
                            <div className="absolute inset-0 bg-white border-r border-gray-100 shadow-2xl p-4 rotate-y-180 backface-hidden" style={{ transform: "rotateY(180deg)" }}>
                                <div className="w-full h-full bg-gray-100 opacity-50 rounded-xl"></div>
                            </div>
                        </motion.div>
                    )}
                </div>
            </div>

            {/* Controls */}
            {currentPage >= 0 && (
                <div className="mt-12 flex items-center gap-6 bg-white/40 backdrop-blur-md p-4 rounded-full shadow-xl border border-white/50">
                    <button
                        onClick={handlePrev}
                        className="w-14 h-14 bg-yellow-400 hover:bg-yellow-500 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-90"
                    >
                        ⬅️
                    </button>
                    <div className="font-black text-purple-900 px-6 py-2 bg-white rounded-full shadow-inner">
                        PAGE {currentPage + 1} / {totalSpreads}
                    </div>
                    <button
                        onClick={handleNext}
                        className="w-14 h-14 bg-pink-500 hover:bg-pink-600 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-90"
                    >
                        ➡️
                    </button>
                    <button
                        onClick={onSave}
                        className="px-8 py-3 bg-purple-700 hover:bg-purple-800 text-white font-black rounded-full shadow-lg"
                    >
                        💾 SAVE
                    </button>
                </div>
            )}
        </div>
    );
}
