# Hugging Face Space: serves the deck, with edit mode for the Space owner (see serve.py)
FROM python:3.12-slim
RUN pip install --no-cache-dir "huggingface_hub>=1.0,<3"
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user
WORKDIR /home/user/app
COPY --chown=user . .
EXPOSE 7860
CMD ["python", "serve.py", "--host", "0.0.0.0", "--port", "7860"]
