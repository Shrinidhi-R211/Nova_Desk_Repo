import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router";
import { ASSISTANT_CONNECTED, askAssistant, findFileProblem } from "../utils/assistant";
import { formatSize } from "../utils/format";
import { Notice } from "./ui";

const STAFF_EXAMPLES = [
    "Summarise the main points of our refund policy.",
    "Which document explains the onboarding steps?",
    "What does the contract say about payment dates?"
];
const CUSTOMER_EXAMPLES = [
    "What does my contract say about payment dates?",
    "Which of my documents mentions support hours?"
];

export default function Assistant() {
    const { user } = useOutletContext();
    const examples = user.user_systemRole === "Customer" ? CUSTOMER_EXAMPLES : STAFF_EXAMPLES;

    // One message: { id, from: "you" | "assistant" | "problem", text, fileName, sources }
    const [messages, setMessages] = useState([]);
    const [question, setQuestion] = useState("");
    const [file, setFile] = useState(null);
    const [fileError, setFileError] = useState("");
    const [waiting, setWaiting] = useState(false);

    const questionBox = useRef(null);
    const fileInput = useRef(null);
    const endOfChat = useRef(null);

    // Keep the newest message in view.
    useEffect(() => {
        if (messages.length) endOfChat.current.scrollIntoView({ block: "nearest" });
    }, [messages, waiting]);

    const addMessage = (message) =>
        setMessages((previous) => [...previous, { id: crypto.randomUUID(), ...message }]);

    const handleSend = async (e) => {
        e.preventDefault();
        const text = question.trim();
        if (!text || waiting) return;

        addMessage({ from: "you", text, fileName: file?.name });
        setQuestion("");
        setFile(null);
        setWaiting(true);
        try {
            const { answer, sources } = await askAssistant({ question: text, file });
            addMessage({ from: "assistant", text: answer, sources });
        } catch (err) {
            addMessage({ from: "problem", text: err.message });
        }
        setWaiting(false);
        questionBox.current?.focus();
    };

    // Enter sends, Shift + Enter starts a new line. isComposing is true while someone
    // picks a letter in, for example, a Hindi or Japanese keyboard.
    const handleKeyDown = (e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) handleSend(e);
    };

    const handleFile = (e) => {
        const chosen = e.target.files[0];
        e.target.value = ""; // lets the same file be chosen again after removing it
        if (!chosen) return;
        const problem = findFileProblem(chosen);
        setFileError(problem);
        if (!problem) setFile(chosen);
    };

    const pickExample = (example) => {
        setQuestion(example);
        questionBox.current.focus();
    };

    return (
        <>
            {!ASSISTANT_CONNECTED && (
                <Notice type="warning">
                    The assistant is not connected yet. You can try this screen, but it cannot answer questions.
                </Notice>
            )}

            <section className="nd-chat" aria-label="Chat with the assistant">
                <div className="nd-chat__messages" aria-live="polite">
                    {messages.length === 0 && (
                        <div className="nd-chat__start">
                            <h2>Ask about your documents</h2>
                            <p className="nd-muted">
                                The assistant will answer from documents you are allowed to see. You can also attach a
                                file and ask about it.
                            </p>
                            <div className="nd-chat__examples">
                                {examples.map((example) => (
                                    <button key={example} className="nd-btn" type="button" onClick={() => pickExample(example)}>{example}</button>
                                ))}
                            </div>
                        </div>
                    )}

                    {messages.map((message) => (
                        <div key={message.id} className={`nd-bubble nd-bubble--${message.from}`}>
                            {message.text}
                            {message.fileName && <small>Attached: {message.fileName}</small>}
                            {message.sources?.length > 0 && (
                                <small>From: {message.sources.map((source) => source.file_name).join(", ")}</small>
                            )}
                        </div>
                    ))}
                    {waiting && <div className="nd-bubble nd-muted">Thinking...</div>}
                    <div ref={endOfChat} />
                </div>

                <form className="nd-chat__composer" onSubmit={handleSend}>
                    <Notice type="error">{fileError}</Notice>
                    {file && (
                        <div className="nd-chat__file">
                            <span>{file.name} ({formatSize(file.size)})</span>
                            <button className="nd-btn nd-btn--plain" type="button" onClick={() => setFile(null)} aria-label="Remove file">✕</button>
                        </div>
                    )}
                    <div className="nd-chat__row">
                        <input ref={fileInput} type="file" accept=".pdf,.docx,.txt" aria-label="Attach a file" hidden onChange={handleFile} />
                        <button className="nd-btn" type="button" onClick={() => fileInput.current.click()}>Attach</button>
                        <textarea
                            ref={questionBox}
                            className="nd-input"
                            rows={1}
                            placeholder="Ask a question"
                            aria-label="Your question"
                            maxLength={2000}
                            value={question}
                            onChange={(e) => setQuestion(e.target.value)}
                            onKeyDown={handleKeyDown}
                        />
                        <button className="nd-btn nd-btn--primary" type="submit" disabled={waiting || !question.trim()}>Send</button>
                    </div>
                </form>
            </section>

            {messages.length > 0 && (
                <div>
                    <button className="nd-btn" type="button" disabled={waiting} onClick={() => setMessages([])}>Clear chat</button>
                </div>
            )}
        </>
    );
}
