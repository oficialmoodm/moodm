from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]  # undertone/


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    undertone_env: str = "development"
    undertone_host: str = "0.0.0.0"
    undertone_port: int = 8000

    # Open-Source Tutor LLM configuration
    tutor_provider: str = "auto"  # auto | ollama | huggingface | openai_compat | fallback
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen2.5:3b"

    hf_local_model: str = "Qwen/Qwen2.5-0.5B-Instruct"

    open_llm_base_url: str = ""
    open_llm_model: str = "qwen2.5-3b-instruct"
    open_llm_api_key: str = ""

    # Optional heavy open-source ML adapters
    enable_demucs: bool = False
    enable_wav2vec_instruments: bool = False
    enable_crepe_pitch: bool = False
    enable_basic_pitch: bool = False

    # Audio & storage
    undertone_storage_dir: str = str(ROOT_DIR / "storage")
    max_audio_mb: int = 35
    target_sr: int = 22050


settings = Settings()
