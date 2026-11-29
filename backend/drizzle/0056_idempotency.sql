-- HTTP idempotency: a client that repeats a write with the same `Idempotency-Key` (a retry after a timeout, a double click) gets the first
-- answer back instead of the write happening twice. One row per (person, key); the stored answer is replayed until the row expires.
CREATE TABLE "idempotency_keys" (
  "user_id" uuid NOT NULL,
  "key" text NOT NULL,
  "method" text NOT NULL,
  "path" text NOT NULL,
  "request_hash" text NOT NULL,
  "status" text DEFAULT 'processing' NOT NULL,
  "response_status" smallint,
  "response_body" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "expires_at" timestamptz NOT NULL,
  PRIMARY KEY ("user_id", "key"),
  CONSTRAINT "idempotency_status_chk" CHECK ("status" IN ('processing', 'done'))
);--> statement-breakpoint
CREATE INDEX "idempotency_expires_idx" ON "idempotency_keys" ("expires_at");
