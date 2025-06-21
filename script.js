const {
    useState,
    useEffect,
    useCallback,
    useMemo,
    useSyncExternalStore
} = React;

const SYMBOL_COLLECTION_TYPE = 'ai_language_symbol_v2';
const MESSAGE_COLLECTION_TYPE = 'ai_conversation_message_v4';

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
        if (!stroke) return; // Defensive check for malformed stroke data.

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

function LanguageGenerator({ onDesignLanguage, onEvolveLanguage, isLanguageCreated, isLoading }) {
    const handleGenerate = () => {
        onDesignLanguage();
    };

    return (
        <div className="generator">
            <h2>1. Language Generation</h2>
            {isLanguageCreated ? (
                 <div className="language-controls">
                    <div className="finalized-message">
                       <i className="fas fa-check-circle"></i> Language Created!
                    </div>
                    <button onClick={onEvolveLanguage} disabled={isLoading}>
                        {isLoading ? 'Evolving...' : 'Evolve Language'}
                    </button>
                 </div>
            ) : (
                <div className="input-group">
                    <button onClick={handleGenerate} disabled={isLoading}>
                        {isLoading ? 'Designing...' : 'Design New Language'}
                    </button>
                    {isLoading && <span className="loading-indicator">AI is inventing an alphabet...</span>}
                </div>
            )}
        </div>
    );
}

function Lexicon({ symbols }) {
    return (
        <div className="lexicon">
            <h2>Lexicon ({symbols.length} Symbols)</h2>
            <div className="lexicon-grid">
                {symbols.map(symbol => (
                    <div key={symbol.id} className="lexicon-item" title={`Meaning: ${symbol.meaning}`}>
                        <SymbolCanvas strokes={symbol.strokes} size={80} />
                        <span className="concept">{symbol.concept}</span>
                        <span className="meaning">{symbol.meaning}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

function Conversation({ symbols, messages, onSendMessage, isLoading, isLanguageCreated }) {
    const [userInput, setUserInput] = React.useState('');
    
    const handleSend = (e) => {
        e.preventDefault();
        if (!userInput.trim() || isLoading || !isLanguageCreated) return;
        onSendMessage(userInput);
        setUserInput('');
    };

    const canvasRef = React.useRef(null);
    
    const lastAiMessage = useMemo(() => messages.find(msg => msg.role === 'ai'), [messages]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        
        const ctx = canvas.getContext('2d');
        if (!lastAiMessage || !lastAiMessage.concepts) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return;
        };
        
        const symbolMap = new Map(symbols.map(s => [s.concept, s.strokes]));
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        const symbolSize = 50;
        let x = 10;
        let y = 10;
        const padding = 10;

        for(const concept of lastAiMessage.concepts) {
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

    }, [lastAiMessage, symbols]);

    return (
        <div className="conversation-display">
            <h2>2. AI Conversation</h2>
            {isLanguageCreated ? (
                 <form onSubmit={handleSend} className="conversation-input">
                    <textarea
                        value={userInput}
                        onChange={(e) => setUserInput(e.target.value)}
                        placeholder="Type your message to the AI..."
                        disabled={isLoading || !isLanguageCreated}
                        rows="2"
                    />
                    <button type="submit" disabled={isLoading || !isLanguageCreated || !userInput.trim()}>
                        {isLoading ? <i className="fas fa-spinner fa-spin"></i> : "Send"}
                    </button>
                </form>
            ) : (
                <p className="placeholder-text">Create a language to begin the conversation.</p>
            )}
             <canvas ref={canvasRef} className="conversation-canvas" width="750" height="150"></canvas>
             <div className="message-history">
                <h3>Message History</h3>
                {messages.length === 0 && isLanguageCreated && <p className="placeholder-text">Say hello to the AI to start the conversation.</p>}
                {messages.length === 0 && !isLanguageCreated && <p className="placeholder-text">No messages yet.</p>}
                <ul>
                    {messages.map((msg) => (
                        <li key={msg.id} className={msg.role === 'user' ? 'user-message' : 'ai-message'}>
                           {msg.role === 'user' ? (
                               <div className="message-text">
                                   <i className="fas fa-user"></i> {msg.text}
                               </div>
                           ) : (
                               <>
                                   <div className="message-concepts">
                                        <i className="fas fa-robot"></i>
                                        {msg.concepts.join(' • ')}
                                    </div>
                                    {msg.interpretation && (
                                        <div className="message-interpretation">
                                            &ldquo;{msg.interpretation}&rdquo;
                                        </div>
                                    )}
                               </>
                           )}
                        </li>
                    ))}
                </ul>
            </div>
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
    const isLanguageCreated = symbols.length > 0;

    const handleDesignLanguage = useCallback(async () => {
        if (isLanguageCreated) return;
        setIsLoading(true);
        setError(null);
        try {
            const systemPrompt = `You are an AI linguist inventing a basic written language from scratch.
The language should consist of 12-18 unique symbols.
For each symbol, you must define:
1. 'name': A short, pronounceable, made-up name for the symbol (e.g., "Kli", "Zet", "Oom").
2. 'meaning': A brief description of its core concept or grammatical function (e.g., "Represents action or verbs", "A common noun marker", "Indicates a question").
3. 'strokes': The drawing instructions for the symbol on a 100x100 canvas. This must be an array of "line" or "arc" objects.

- A 'line' has 'from' and 'to' properties, each an array of [x, y].
- An 'arc' has 'center' [x, y], 'radius', 'startAngle', and 'endAngle' in radians.

Respond ONLY with a single JSON object with a key "alphabet", which is an array of symbol objects. Ensure all symbols are visually distinct and relatively simple.

Example of a single symbol object in the "alphabet" array:
{
  "name": "Fex",
  "meaning": "Represents living beings or animals.",
  "strokes": [
    { "type": "arc", "center": [50, 40], "radius": 20, "startAngle": 3.14, "endAngle": 0 },
    { "type": "line", "from": [30, 40], "to": [30, 70] },
    { "type": "line", "from": [70, 40], "to": [70, 70] }
  ]
}`;
            const completion = await websim.chat.completions.create({
                messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: 'Design the language now.' }],
                json: true,
            });

            const result = JSON.parse(completion.content);
            if (result.alphabet && Array.isArray(result.alphabet)) {
                // Clear any previous messages when a new language is created
                const oldMessages = room.collection(MESSAGE_COLLECTION_TYPE).getList();
                const deletePromises = oldMessages.map(msg => room.collection(MESSAGE_COLLECTION_TYPE).delete(msg.id));
                await Promise.all(deletePromises);

                const createPromises = result.alphabet.map(symbol => {
                    return room.collection(SYMBOL_COLLECTION_TYPE).create({
                        concept: symbol.name,
                        meaning: symbol.meaning,
                        strokes: symbol.strokes,
                    });
                });
                await Promise.all(createPromises);

            } else {
                throw new Error("Invalid format from AI. Expected '{ \"alphabet\": [...] }'");
            }
        } catch (e) {
            console.error(e);
            setError("Failed to design language. The AI might have returned an unexpected format.");
        } finally {
            setIsLoading(false);
        }
    }, [isLanguageCreated]);

    const handleEvolveLanguage = useCallback(async () => {
        if (!isLanguageCreated) return;
        setIsLoading(true);
        setError(null);
        try {
            const currentLexiconJSON = JSON.stringify(sortedSymbols.map(s => ({ name: s.concept, meaning: s.meaning })), null, 2);
            
            const systemPrompt = `You are an AI linguist tasked with evolving an existing written language.
You will be given the current lexicon of the language (names and meanings). Your task is to analyze it, identify its limitations, and improve it.
You can add new symbols, modify existing ones (change their meaning or visual representation), or remove redundant ones.
The goal is to make the language more expressive and functional.

The current lexicon is provided below in JSON format:
${currentLexiconJSON}

After analyzing the current language, generate a new, improved lexicon.
The new lexicon should have between 15 and 25 symbols.
For each symbol, you must define:
1. 'name': A short, pronounceable, made-up name for the symbol. You can reuse old names if the concept is similar.
2. 'meaning': A brief description of its core concept or grammatical function.
3. 'strokes': The drawing instructions for the symbol on a 100x100 canvas. This must be an array of "line" or "arc" objects.

Respond ONLY with a single JSON object with a key "alphabet", which is an array of symbol objects for the *complete new lexicon*. Do not just provide the changes.`;

            const completion = await websim.chat.completions.create({
                messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: 'Evolve the language now based on the provided lexicon.' }],
                json: true,
            });

            const result = JSON.parse(completion.content);

            if (result.alphabet && Array.isArray(result.alphabet)) {
                // Clear old symbols
                const deleteSymbolPromises = symbols.map(s => room.collection(SYMBOL_COLLECTION_TYPE).delete(s.id));
                await Promise.all(deleteSymbolPromises);

                // Clear old messages
                const oldMessages = room.collection(MESSAGE_COLLECTION_TYPE).getList();
                const deleteMessagePromises = oldMessages.map(msg => room.collection(MESSAGE_COLLECTION_TYPE).delete(msg.id));
                await Promise.all(deleteMessagePromises);

                // Create new symbols
                const createPromises = result.alphabet.map(symbol => {
                    return room.collection(SYMBOL_COLLECTION_TYPE).create({
                        concept: symbol.name,
                        meaning: symbol.meaning,
                        strokes: symbol.strokes,
                    });
                });
                await Promise.all(createPromises);

            } else {
                throw new Error("Invalid format from AI. Expected '{ \"alphabet\": [...] }'");
            }
        } catch (e) {
            console.error(e);
            setError("Failed to evolve language. The AI might have returned an unexpected format.");
        } finally {
            setIsLoading(false);
        }
    }, [isLanguageCreated, symbols, sortedSymbols]);

    const handleSendMessage = useCallback(async (userText) => {
        if (!isLanguageCreated) return;
        setIsLoading(true);
        setError(null);
        try {
            await room.collection(MESSAGE_COLLECTION_TYPE).create({
                role: 'user',
                text: userText,
            });

            const lexicon = sortedSymbols.map(s => `"${s.concept}" (meaning: ${s.meaning})`).join(", ");
            const systemPrompt = `You are an AI that communicates using a special language you've invented. You are having a conversation with a human.
The human will speak English. You must respond using ONLY the "words" (concepts) from your language's lexicon.
Your language's lexicon: [${lexicon}].

After creating your response using your language's concepts, you MUST provide a simple, one-sentence English interpretation of what you said.

Respond ONLY with a JSON object with two keys:
1. "concepts": an array of strings, where each string is a word from your lexicon.
2. "interpretation": a string containing the English translation of your response.

Keep your "concepts" array short (2-5 words). The conversation should be simple and abstract, reflecting the meanings of the words.

Example Response:
{
  "concepts": ["Kli", "Oom", "Fex"],
  "interpretation": "An animal questions its existence."
}`;

            const conversationHistoryForPrompt = messages.slice(0, 5).reverse().map(m => {
                if (m.role === 'user') {
                    return { role: 'user', content: m.text };
                } else if (m.role === 'ai') {
                    return { role: 'assistant', content: JSON.stringify({ concepts: m.concepts, interpretation: m.interpretation }) };
                }
                 // For backwards compatibility with old message format
                if (m.concepts && m.interpretation) {
                    return { role: 'assistant', content: JSON.stringify({concepts: m.concepts, interpretation: m.interpretation}) };
                }
                return null;
            }).filter(Boolean);


            const completion = await websim.chat.completions.create({
                messages: [
                    { role: 'system', content: systemPrompt },
                     ...conversationHistoryForPrompt,
                    { role: 'user', content: userText }
                ],
                json: true,
            });
            const result = JSON.parse(completion.content);
            if (result.concepts && Array.isArray(result.concepts) && typeof result.interpretation === 'string') {
                 await room.collection(MESSAGE_COLLECTION_TYPE).create({
                    role: 'ai',
                    concepts: result.concepts,
                    interpretation: result.interpretation,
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

    }, [sortedSymbols, messages, isLanguageCreated]);

    return (
        <div className="app-container">
            <header>
                <h1><i className="fas fa-language"></i> AI Language Genesis</h1>
                <p>An experiment in emergent communication. First, an AI designs a new visual language. Then, it uses that language to communicate with itself.</p>
            </header>
            <main>
                <div className="left-panel">
                    <LanguageGenerator 
                        onDesignLanguage={handleDesignLanguage} 
                        onEvolveLanguage={handleEvolveLanguage} 
                        isLanguageCreated={isLanguageCreated} 
                        isLoading={isLoading} 
                    />
                    {error && <div className="error-message">{error}</div>}
                    <Lexicon symbols={sortedSymbols} />
                </div>
                <div className="right-panel">
                     <Conversation 
                        symbols={sortedSymbols} 
                        messages={messages} 
                        onSendMessage={handleSendMessage}
                        isLoading={isLoading}
                        isLanguageCreated={isLanguageCreated}
                     />
                </div>
            </main>
        </div>
    );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);