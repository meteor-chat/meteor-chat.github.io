import js from "@eslint/js";
export default [
    { ignores: ["vendor/**", ".wrangler/**", ".agents/**", ".kiro/**", "evals/fixtures/**", "evals/results/**"] },
    js.configs.recommended,
    {
        files: ["worker/**/*.js"],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: "module",
            globals: {
                fetch: "readonly",
                Request: "readonly",
                Response: "readonly",
                Headers: "readonly",
                URL: "readonly",
                ReadableStream: "readonly",
                TransformStream: "readonly",
                TextEncoder: "readonly",
                TextDecoder: "readonly",
                AbortController: "readonly",
                WebSocketPair: "readonly",
                WebSocketRequestResponsePair: "readonly",
                crypto: "readonly",
                btoa: "readonly",
                atob: "readonly",
                console: "readonly",
                setTimeout: "readonly",
                clearTimeout: "readonly"
            }
        }
    },
    {
        files: ["bridge/**/*.js", "agent-bridge/**/*.js"],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: "module",
            globals: {
                process: "readonly",
                console: "readonly",
                Buffer: "readonly",
                URL: "readonly",
                TextDecoder: "readonly",
                setTimeout: "readonly",
                clearTimeout: "readonly",
                setInterval: "readonly",
                clearInterval: "readonly"
            }
        }
    },
    {
        files: ["evals/**/*.js", "evals/**/*.mjs"],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: "module",
            globals: {
                process: "readonly",
                console: "readonly",
                Buffer: "readonly",
                URL: "readonly",
                TextDecoder: "readonly",
                TextEncoder: "readonly",
                Request: "readonly",
                Response: "readonly",
                ReadableStream: "readonly",
                setTimeout: "readonly",
                clearTimeout: "readonly"
            }
        }
    },
    {
        files: ["tests/**/*.js", "vitest.config.js"],
        languageOptions: {
            globals: {
                process: "readonly",
                global: "readonly",
                Buffer: "readonly",
                btoa: "readonly",
                atob: "readonly",
                EventTarget: "readonly",
                __dirname: "readonly"
            }
        }
    },
    {
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: "module",
            globals: {
                window: "readonly",
                document: "readonly",
                console: "readonly",
                fetch: "readonly",
                AbortController: "readonly",
                setTimeout: "readonly",
                clearTimeout: "readonly",
                setInterval: "readonly",
                clearInterval: "readonly",
                sessionStorage: "readonly",
                DOMParser: "readonly",
                Event: "readonly",
                requestAnimationFrame: "readonly",
                cancelAnimationFrame: "readonly",
                URL: "readonly",
                Date: "readonly",
                Math: "readonly",
                String: "readonly",
                JSON: "readonly",
                TextDecoder: "readonly",
                localStorage: "readonly",
                navigator: "readonly",
                Blob: "readonly",
                ImageData: "readonly",
                Worker: "readonly",
                self: "readonly",
                marked: "readonly",
                DOMPurify: "readonly",
                katex: "readonly",
                hljs: "readonly",
                history: "readonly",
                performance: "readonly",
                IntersectionObserver: "readonly",
                MutationObserver: "readonly",
                math: "readonly",
                RTCPeerConnection: "readonly",
                RTCSessionDescription: "readonly",
                RTCIceCandidate: "readonly",
                MediaStream: "readonly",
                AudioContext: "readonly",
                WebSocket: "readonly",
                URLSearchParams: "readonly",
                crypto: "readonly"
            }
        },
        rules: {
            "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
            "no-undef": "error",
            "no-empty": ["error", { "allowEmptyCatch": true }],
            "preserve-caught-error": "off",
            "no-useless-assignment": "off"
        }
    }
];