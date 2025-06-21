const {
    useState,
    useEffect,
    useCallback,
    useMemo,
    useSyncExternalStore
} = React;

const MAX_GENERATIONS = 26;
const SYMBOL_COLLECTION_TYPE = 'ai_language_symbol_v1';
const MESSAGE_COLLECTION_TYPE = 'ai_conversation_message_v1';

const room = new WebsimSocket();

function drawSymbol(ctx, strokes, size = 100) {
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.scale(size / 100, size / 100); // Scale to fit canvas size
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#333';
    ctx.lineCap = 'round';

    if (!strokes) return;

    strokes.forEach(stroke => {
        ctx.beginPath();
        if (stroke.type === 'line') {
            ctx.moveTo(stroke.from[0], stroke.from[1]);
            ctx.lineTo(stroke.to[0], stroke.to[1]);
        } else if (stroke.type === 'arc') {
            ctx.arc(stroke.center[0], stroke.center[1], stroke.radius, stroke.startAngle, stroke.endAngle);
        }
        ctx.stroke();
    });
    ctx.restore();
}

const SymbolCanvas = ({ strokes, size = 100 }) => {
    const canvasRef = React.useRef(null);
    useEffect(() => {
        if (canvasRef.current) {
            const ctx = canvasRef.current.getContext('2d');
            drawSymbol(ctx, strokes, size);
        }
    }, [strokes, size]);

    return <canvas ref={canvasRef} width={size} height={size}></canvas>;
};

function LanguageGenerator({ onGenerate, generationCount, isLoading }) {
    const [concept, setConcept] = useState('');
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const nextChar = alphabet[generationCount] || '';

    useEffect(() => {
        if (nextChar) {
            setConcept(`The letter ${nextChar}`);
        } else {
            setConcept('');
        }
    }, [generationCount, nextChar]);
    
    const isFinalized = generationCount >= MAX_GENERATIONS;

    const handleGenerate = () => {
        if (concept.trim()) {
            onGenerate(concept.trim());
        }
    };

    return (
        <div className="generator">
            <h2>1. Language Generation</h2>
            <div className="generation-counter">Creations remaining: {Math.max(0, MAX_GENERATIONS - generationCount)}</div>
            {isFinalized ? (
                 <div className="finalized-message">Language Finalized! Proceed to conversation.</div>
            ) : (
                <>
                    <div className="input-group">
                        <input
                            type="text"
                            value={concept}
                            onChange={(e) => setConcept(e.target.value)}
                            placeholder="Enter a concept (e.g., The letter A)"
                            disabled={isLoading}
                        />
                        <button onClick={handleGenerate} disabled={isLoading || !concept.trim()}>
                            {isLoading ? 'Generating...' : 'Generate Symbol'}
                        </button>
                    </div>
                    {isLoading && <span className="loading-indicator">AI is thinking...</span>}
                </>
            )}
        </div>
    );
}

function Lexicon({ symbols }) {
    return (
        <div className="lexicon">
            <h2>Lexicon</h2>
            <div className="lexicon-grid">
                {symbols.map(symbol => (
                    <div key={symbol.id} className="lexicon-item">
                        <SymbolCanvas strokes={symbol.strokes} size={80} />
                        <span className="concept">{symbol.concept}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

function Conversation({ symbols, messages, onNewMessage, isLoading }) {
    const isLanguageReady = symbols.length >= MAX_GENERATIONS;

    const handleConverse = () => {
        onNewMessage();
    };
    
    const canvasRef = React.useRef(null);
    
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !messages.length) return;
        
        const ctx = canvas.getContext('2d');
        const lastMessage = messages[0]; // newest message first
        if(!lastMessage || !lastMessage.concepts) return;

        const symbolMap = new Map(symbols.map(s => [s.concept, s.strokes]));
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        const symbolSize = 50;
        let x = 10;
        let y = 10;
        const padding = 10;

        for(const concept of lastMessage.concepts) {
            const strokes = symbolMap.get(concept);
            if(strokes) {
                if (x + symbolSize > canvas.width) {
                    x = 10;
                    y += symbolSize + padding;
                }
                ctx.save();
                ctx.translate(x, y);
                drawSymbol(ctx, strokes, symbolSize);
                ctx.restore();
                x += symbolSize + padding;
            }
        }

    }, [messages, symbols]);

    return (
        <div className="conversation-display">
            <h2>2. AI Conversation</h2>
            {isLanguageReady ? (
                <div className="conversation-starter">
                    <button onClick={handleConverse} disabled={isLoading}>
                        {isLoading ? 'Thinking...' : 'Generate Next AI Message'}
                    </button>
                    {isLoading && <span className="loading-indicator">AI is conversing...</span>}
                </div>
            ) : (
                <p>Complete language generation ({MAX_GENERATIONS} symbols) to begin the conversation.</p>
            )}
             <canvas ref={canvasRef} className="conversation-canvas" width="750" height="300"></canvas>
        </div>
    );
}

function App() {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);

    const symbols = useSyncExternalStore(
        room.collection(SYMBOL_COLLECTION_TYPE).subscribe,
        room.collection(SYMBOL_COLLECTION_TYPE).getList
    ) || [];

    const messages = useSyncExternalStore(
        room.collection(MESSAGE_COLLECTION_TYPE).subscribe,
        room.collection(MESSAGE_COLLECTION_TYPE).getList
    ) || [];
    
    const sortedSymbols = useMemo(() => [...symbols].reverse(), [symbols]);

    const handleGenerateSymbol = useCallback(async (concept) => {
        if (symbols.length >= MAX_GENERATIONS) return;
        setIsLoading(true);
        setError(null);
        try {
            const systemPrompt = `You are an AI linguist creating a new written language. For a given concept, you must design a simple, unique symbol made of strokes.
Respond ONLY with a JSON object containing a "strokes" array.
Each stroke can be a "line" or an "arc".
The drawing area is a 100x100 box. Coordinates should be within this box.
- A line has 'from' and 'to' properties, each an array of [x, y].
- An arc has 'center' [x, y], 'radius', 'startAngle', and 'endAngle' in radians (0 to 2*PI).

Example for "The letter L":
{
  "strokes": [
    { "type": "line", "from": [20, 20], "to": [20, 80] },
    { "type": "line", "from": [20, 80], "to": [80, 80] }
  ]
}`;
            const completion = await websim.chat.completions.create({
                messages: [{
                    role: 'system',
                    content: systemPrompt
                }, {
                    role: 'user',
                    content: `Generate a symbol for: "${concept}"`
                }],
                json: true,
            });

            const result = JSON.parse(completion.content);
            if (result.strokes) {
                await room.collection(SYMBOL_COLLECTION_TYPE).create({
                    concept: concept,
                    strokes: result.strokes,
                });
            } else {
                throw new Error("Invalid format from AI.");
            }
        } catch (e) {
            console.error(e);
            setError("Failed to generate symbol. The AI might have returned an unexpected format.");
        } finally {
            setIsLoading(false);
        }
    }, [symbols.length]);

    const handleNewMessage = useCallback(async () => {
        if (sortedSymbols.length < MAX_GENERATIONS) return;
        setIsLoading(true);
        setError(null);
        try {
            const lexicon = sortedSymbols.map(s => `"${s.concept}"`).join(", ");
            const systemPrompt = `You are an AI having a conversation with yourself using a new language.
The available "words" (concepts) in the language are: [${lexicon}].
You must construct your next thought or sentence using ONLY these words.
Respond ONLY with a JSON object with a single key "concepts", which is an array of strings from the available words.
Keep sentences short, 2-5 words. The conversation should be simple and abstract.
Example Response:
{ "concepts": ["The letter H", "The letter I"] }`;

            const conversationHistoryForPrompt = messages.slice(0, 5).map(m => ({
                role: 'assistant', // Representing past AI thoughts
                content: JSON.stringify({concepts: m.concepts})
            }));

            const completion = await websim.chat.completions.create({
                messages: [
                    { role: 'system', content: systemPrompt },
                     ...conversationHistoryForPrompt,
                    { role: 'user', content: 'What is your next thought?' }
                ],
                json: true,
            });
            const result = JSON.parse(completion.content);
            if (result.concepts && Array.isArray(result.concepts)) {
                 await room.collection(MESSAGE_COLLECTION_TYPE).create({
                    concepts: result.concepts,
                });
            } else {
                throw new Error("Invalid format from AI for conversation.")
            }
        } catch (e) {
            console.error(e);
            setError("Failed to generate message.");
        } finally {
            setIsLoading(false);
        }

    }, [sortedSymbols, messages]);

    return (
        <div className="app-container">
            <div className="left-panel">
                <LanguageGenerator 
                    onGenerate={handleGenerateSymbol} 
                    generationCount={symbols.length} 
                    isLoading={isLoading} 
                />
                <Lexicon symbols={sortedSymbols} />
            </div>
            <div className="right-panel">
                 <Conversation 
                    symbols={sortedSymbols} 
                    messages={messages} 
                    onNewMessage={handleNewMessage}
                    isLoading={isLoading}
                 />
            </div>
        </div>
    );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);

