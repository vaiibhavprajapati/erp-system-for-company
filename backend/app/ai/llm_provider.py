from abc import ABC, abstractmethod
from typing import Dict, List, Optional
import httpx

from app.core.config import get_settings

settings = get_settings()


class LLMProvider(ABC):
    provider_name: str = "base"

    @abstractmethod
    def generate(self, system_prompt: str, user_prompt: str, context_blocks: Optional[List[str]] = None) -> str:
        raise NotImplementedError


class LocalGroundedProvider(LLMProvider):
    """Deterministic zero-hallucination local synthesizer when external LLM sharing is disabled."""

    provider_name = "local_grounded"

    def generate(self, system_prompt: str, user_prompt: str, context_blocks: Optional[List[str]] = None) -> str:
        if context_blocks:
            joined = "\n".join(f"- {b}" for b in context_blocks[:5])
            return f"Based on verified company records:\n{joined}"
        return "Query processed using grounded enterprise tool outputs."


class OpenAIProvider(LLMProvider):
    provider_name = "openai"

    def generate(self, system_prompt: str, user_prompt: str, context_blocks: Optional[List[str]] = None) -> str:
        if not settings.ALLOW_EXTERNAL_AI_DATA_SHARING or not settings.OPENAI_API_KEY:
            return LocalGroundedProvider().generate(system_prompt, user_prompt, context_blocks)
        ctx = "\n\n".join(context_blocks or [])
        resp = httpx.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
            json={
                "model": settings.OPENAI_MODEL,
                "temperature": 0.1,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": f"Context:\n{ctx}\n\nQuestion: {user_prompt}"},
                ],
            },
            timeout=20.0,
        )
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]


class AnthropicProvider(LLMProvider):
    provider_name = "anthropic"

    def generate(self, system_prompt: str, user_prompt: str, context_blocks: Optional[List[str]] = None) -> str:
        if not settings.ALLOW_EXTERNAL_AI_DATA_SHARING or not settings.ANTHROPIC_API_KEY:
            return LocalGroundedProvider().generate(system_prompt, user_prompt, context_blocks)
        ctx = "\n\n".join(context_blocks or [])
        resp = httpx.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": settings.ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
            },
            json={
                "model": settings.ANTHROPIC_MODEL,
                "max_tokens": 800,
                "system": system_prompt,
                "messages": [{"role": "user", "content": f"Context:\n{ctx}\n\nQuestion: {user_prompt}"}],
            },
            timeout=20.0,
        )
        resp.raise_for_status()
        return resp.json()["content"][0]["text"]


class OllamaProvider(LLMProvider):
    provider_name = "ollama"

    def generate(self, system_prompt: str, user_prompt: str, context_blocks: Optional[List[str]] = None) -> str:
        ctx = "\n\n".join(context_blocks or [])
        try:
            resp = httpx.post(
                f"{settings.OLLAMA_BASE_URL.rstrip('/')}/api/chat",
                json={
                    "model": settings.OLLAMA_MODEL,
                    "stream": False,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": f"Context:\n{ctx}\n\nQuestion: {user_prompt}"},
                    ],
                },
                timeout=15.0,
            )
            resp.raise_for_status()
            return resp.json()["message"]["content"]
        except Exception:
            return LocalGroundedProvider().generate(system_prompt, user_prompt, context_blocks)


def get_llm_provider() -> LLMProvider:
    mode = settings.LLM_PROVIDER.lower()
    if mode == "openai" and settings.ALLOW_EXTERNAL_AI_DATA_SHARING and settings.OPENAI_API_KEY:
        return OpenAIProvider()
    if mode == "anthropic" and settings.ALLOW_EXTERNAL_AI_DATA_SHARING and settings.ANTHROPIC_API_KEY:
        return AnthropicProvider()
    if mode == "ollama":
        return OllamaProvider()
    if mode == "auto":
        if settings.ALLOW_EXTERNAL_AI_DATA_SHARING and settings.OPENAI_API_KEY:
            return OpenAIProvider()
        if settings.ALLOW_EXTERNAL_AI_DATA_SHARING and settings.ANTHROPIC_API_KEY:
            return AnthropicProvider()
    return LocalGroundedProvider()


def get_provider_status() -> Dict[str, object]:
    provider = get_llm_provider()
    return {
        "active_provider": provider.provider_name,
        "configured_mode": settings.LLM_PROVIDER,
        "external_data_sharing_allowed": settings.ALLOW_EXTERNAL_AI_DATA_SHARING,
    }
