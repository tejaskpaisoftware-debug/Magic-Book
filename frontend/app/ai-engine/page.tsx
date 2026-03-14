export default function AIEnginePage() {
    const aiEngineUrl = process.env.NEXT_PUBLIC_AI_ENGINE_URL || "http://localhost:5001";
    return (
        <div className="w-full h-screen">
            <iframe
                src={aiEngineUrl}
                className="w-full h-full border-none"
            />
        </div>
    );
}