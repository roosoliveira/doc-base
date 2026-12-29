-- Âncora exata do título da seção do trecho (mesmo id gerado no HTML do Site Público)
ALTER TABLE chunks ADD COLUMN IF NOT EXISTS anchor text;
