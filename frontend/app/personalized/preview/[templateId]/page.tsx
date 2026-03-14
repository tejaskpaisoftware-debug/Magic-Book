"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { API_BASE } from "@/lib/api";

interface Template {
    id: string;
    title: string;
    description: string;
    color: string;
    pages: { page_number: number; text: string; image_prompt: string }[];
}

export default function TemplatePreview() {
    const { templateId } = useParams();
    const router = useRouter();
    const [template, setTemplate] = useState<Template | null>(null);
    const [currentPage, setCurrentPage] = useState(0);

    useEffect(() => {
        fetch(`${API_BASE}/personalized/templates`)
            .then((res) => res.json())
            .then((data: Template[]) => {
                const found = data.find((t) => t.id === templateId);
                if (found) setTemplate(found);
            })
            .catch(console.error);
    }, [templateId]);

    if (!template) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-indigo-900 text-white font-black text-2xl">
                Loading Preview... 🪄
            </div>
        );
    }

    const pages = template.pages;
    const isFirstPage = currentPage === 0;
    const isLastPage = currentPage === pages.length - 1;

    const handleNext = () => {
        if (!isLastPage) setCurrentPage((p) => p + 1);
    };

    const handlePrev = () => {
        if (!isFirstPage) setCurrentPage((p) => p - 1);
    };

    return (
        <div
            className="min-h-screen py-10 px-4 flex flex-col items-center"
            style={{
                background: `linear-gradient(to bottom, #1e1b4b, ${template.color}66)`,
                fontFamily: "'Fredoka One', cursive"
            }}
        >
            {/* Header Bar */}
            <div className="w-full max-w-6xl mb-8 flex flex-col sm:flex-row justify-between items-center bg-white/10 backdrop-blur-md p-4 rounded-3xl border border-white/20 shadow-xl gap-4">
                <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => router.push('/personalized')}
                    className="px-6 py-2 bg-white text-indigo-900 rounded-full font-bold shadow-md hover:bg-gray-100 transition-colors"
                >
                    ← Back to Gallery
                </motion.button>

                <h1 className="text-2xl sm:text-3xl font-black text-white text-center flex-1">
                    Preview: {template.title}
                </h1>

                <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => router.push(`/personalized/upload/${template.id}`)}
                    className="px-8 py-3 bg-gradient-to-r from-yellow-400 to-orange-500 text-indigo-900 rounded-full font-black shadow-lg hover:shadow-yellow-500/50 transition-all border-2 border-yellow-300"
                >
                    USE THIS TEMPLATE ✨
                </motion.button>
            </div>

            {/* Book Container */}
            <div className="w-full max-w-5xl flex-1 flex items-center justify-center relative mt-4">
                <AnimatePresence mode="wait">
                    <motion.div
                        key={currentPage}
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.3 }}
                        className="bg-white rounded-xl shadow-2xl flex flex-col md:flex-row w-full aspect-[4/3] md:aspect-[8/5] relative border border-gray-200 overflow-hidden"
                        style={{
                            boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)"
                        }}
                    >
                        {/* Book Spine (Middle fold effect) */}
                        <div className="hidden md:block absolute left-1/2 top-0 bottom-0 w-8 -ml-4 bg-gradient-to-r from-transparent via-gray-300 to-transparent z-20 pointer-events-none opacity-50" style={{ boxShadow: "inset 0 0 10px rgba(0,0,0,0.1)" }}></div>

                        {/* Left Page: Image */}
                        <div className="w-full md:w-1/2 h-1/2 md:h-full bg-gray-50 relative p-4 md:p-8 flex items-center justify-center">
                            <div className="w-full h-full relative rounded-lg overflow-hidden shadow-inner border border-gray-200 bg-white">
                                <img
                                    src={`/defaults/${template.id}/page-${pages[currentPage].page_number}.png`}
                                    alt={`Page ${pages[currentPage].page_number}`}
                                    className="w-full h-full object-cover"
                                    onError={(e) => {
                                        (e.target as HTMLImageElement).src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><rect width="100%" height="100%" fill="%23f1f5f9"/><text x="50%" y="50%" font-family="sans-serif" font-size="16" fill="%2394a3b8" text-anchor="middle" dominant-baseline="middle">Generating image...</text></svg>'
                                    }}
                                />
                            </div>
                        </div>

                        {/* Right Page: Text */}
                        <div className="w-full md:w-1/2 h-1/2 md:h-full p-6 md:p-12 flex flex-col bg-[#fffefc]">
                            <div className="flex-1 flex items-center justify-center">
                                <p className="text-lg md:text-2xl text-gray-800 text-center leading-loose font-medium" style={{ fontFamily: 'Georgia, serif' }}>
                                    {pages[currentPage].text.replace(/\[HERO\]/gi, "Alex")}
                                </p>
                            </div>

                            <div className="w-full text-center text-gray-400 font-bold mt-4 pt-4 border-t border-gray-100">
                                {currentPage + 1}
                            </div>
                        </div>
                    </motion.div>
                </AnimatePresence>
            </div>

            {/* Pagination Controls */}
            <div className="flex justify-center items-center gap-6 mt-8">
                <motion.button
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={handlePrev}
                    disabled={isFirstPage}
                    className={`w-14 h-14 rounded-full flex items-center justify-center text-white font-black text-2xl transition-all shadow-lg border-2 border-white/20 ${isFirstPage ? 'bg-white/10 opacity-50 cursor-not-allowed' : 'bg-white/20 hover:bg-white/40 backdrop-blur-md'
                        }`}
                >
                    ←
                </motion.button>

                <div className="text-white font-black text-lg bg-black/40 backdrop-blur-md py-2 px-8 rounded-full border border-white/10 shadow-inner">
                    PAGE {currentPage + 1} OF {pages.length}
                </div>

                <motion.button
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={handleNext}
                    disabled={isLastPage}
                    className={`w-14 h-14 rounded-full flex items-center justify-center text-white font-black text-2xl transition-all shadow-lg border-2 border-white/20 ${isLastPage ? 'bg-white/10 opacity-50 cursor-not-allowed' : 'bg-white/30 hover:bg-white/50 backdrop-blur-md'
                        }`}
                >
                    →
                </motion.button>
            </div>

            {/* Note */}
            <div className="mt-8 text-white/60 text-sm font-medium bg-black/20 px-6 py-2 rounded-full">
                💡 Note: This is an example layout. Your book will feature your hero's name and personalized face!
            </div>
        </div>
    );
}
