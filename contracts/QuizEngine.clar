(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-ANSWER u101)
(define-constant ERR-MODULE-NOT-FOUND u102)
(define-constant ERR-ALREADY-COMPLETED u103)
(define-constant ERR-INVALID-MODULE-ID u104)
(define-constant ERR-INVALID-ANSWER-HASH u105)
(define-constant ERR-INVALID-REWARD-AMOUNT u106)
(define-constant ERR-INVALID-QUESTION-COUNT u107)
(define-constant ERR-INVALID-DIFFICULTY u108)
(define-constant ERR-INVALID-TIMESTAMP u109)
(define-constant ERR-ATTEMPTS-EXCEEDED u110)
(define-constant ERR-INVALID-PRINCIPAL u111)
(define-constant ERR-TRANSFER-FAILED u112)
(define-constant ERR-MINT-FAILED u113)
(define-constant ERR-MODULE-ALREADY-EXISTS u114)
(define-constant ERR-INVALID-DESCRIPTION u115)
(define-constant ERR-INVALID-TITLE u116)
(define-constant ERR-NO-ATTEMPTS-LEFT u117)
(define-constant ERR-INVALID-STATUS u118)
(define-constant ERR-UPDATE-NOT-ALLOWED u119)
(define-constant ERR-INVALID-UPDATE-PARAM u120)

(define-data-var admin principal tx-sender)
(define-data-var max-attempts uint u3)
(define-data-var next-module-id uint u1)

(define-map Modules
  uint
  {
    title: (string-utf8 100),
    description: (string-utf8 500),
    question-count: uint,
    difficulty: uint,
    reward-amount: uint,
    timestamp: uint,
    creator: principal,
    status: bool
  }
)

(define-map ModuleQuizzes
  { module-id: uint }
  { answer-hash: (buff 32) }
)

(define-map UserProgress
  { user: principal, module-id: uint }
  {
    attempts: uint,
    completed: bool,
    score: uint,
    last-attempt: uint
  }
)

(define-trait nft-trait
  (
    (mint (principal uint) (response bool uint))
    (get-owner (uint) (response principal uint))
  )
)

(define-trait token-trait
  (
    (transfer (uint principal principal) (response bool uint))
    (get-balance (principal) (response uint uint))
  )
)

(define-data-var nft-contract principal 'SP000000000000000000002Q6VF78)
(define-data-var token-contract principal 'SP000000000000000000002Q6VF78)

(define-read-only (get-module (module-id uint))
  (map-get? Modules module-id)
)

(define-read-only (get-user-progress (user principal) (module-id uint))
  (map-get? UserProgress {user: user, module-id: module-id})
)

(define-read-only (get-quiz-hash (module-id uint))
  (map-get? ModuleQuizzes {module-id: module-id})
)

(define-read-only (is-module-active (module-id uint))
  (match (get-module module-id)
    module (ok (get status module))
    (err ERR-MODULE-NOT-FOUND)
  )
)

(define-private (validate-title (title (string-utf8 100)))
  (if (and (> (len title) u0) (<= (len title) u100))
    (ok true)
    (err ERR-INVALID-TITLE))
)

(define-private (validate-description (desc (string-utf8 500)))
  (if (<= (len desc) u500)
    (ok true)
    (err ERR-INVALID-DESCRIPTION))
)

(define-private (validate-question-count (count uint))
  (if (and (> count u0) (<= count u50))
    (ok true)
    (err ERR-INVALID-QUESTION-COUNT))
)

(define-private (validate-difficulty (diff uint))
  (if (and (>= diff u1) (<= diff u5))
    (ok true)
    (err ERR-INVALID-DIFFICULTY))
)

(define-private (validate-reward-amount (amount uint))
  (if (> amount u0)
    (ok true)
    (err ERR-INVALID-REWARD-AMOUNT))
)

(define-private (validate-answer-hash (hash (buff 32)))
  (if (is-eq (len hash) u32)
    (ok true)
    (err ERR-INVALID-ANSWER-HASH))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p tx-sender))
    (ok true)
    (err ERR-INVALID-PRINCIPAL))
)

(define-private (validate-attempts (progress {attempts: uint, completed: bool, score: uint, last-attempt: uint}))
  (if (get completed progress)
    (err ERR-ALREADY-COMPLETED)
    (if (>= (get attempts progress) (var-get max-attempts))
      (err ERR-ATTEMPTS-EXCEEDED)
      (ok true)))
)

(define-public (set-nft-contract (contract principal))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
    (var-set nft-contract contract)
    (ok true)
  )
)

(define-public (set-token-contract (contract principal))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
    (var-set token-contract contract)
    (ok true)
  )
)

(define-public (set-max-attempts (new-max uint))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE-PARAM))
    (var-set max-attempts new-max)
    (ok true)
  )
)

(define-public (add-module (title (string-utf8 100)) (description (string-utf8 500)) (question-count uint) (difficulty uint) (reward-amount uint) (answer-hash (buff 32)))
  (let
    (
      (module-id (var-get next-module-id))
    )
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
    (try! (validate-title title))
    (try! (validate-description description))
    (try! (validate-question-count question-count))
    (try! (validate-difficulty difficulty))
    (try! (validate-reward-amount reward-amount))
    (try! (validate-answer-hash answer-hash))
    (asserts! (is-none (map-get? Modules module-id)) (err ERR-MODULE-ALREADY-EXISTS))
    (map-set Modules module-id
      {
        title: title,
        description: description,
        question-count: question-count,
        difficulty: difficulty,
        reward-amount: reward-amount,
        timestamp: block-height,
        creator: tx-sender,
        status: true
      }
    )
    (map-set ModuleQuizzes {module-id: module-id} {answer-hash: answer-hash})
    (var-set next-module-id (+ module-id u1))
    (print { event: "module-added", id: module-id })
    (ok module-id)
  )
)

(define-public (update-module-status (module-id uint) (new-status bool))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR-NOT-AUTHORIZED))
    (match (map-get? Modules module-id)
      module
      (begin
        (map-set Modules module-id (merge module {status: new-status}))
        (print { event: "module-status-updated", id: module-id, status: new-status })
        (ok true)
      )
      (err ERR-MODULE-NOT-FOUND)
    )
  )
)

(define-public (submit-quiz-answer (module-id uint) (answer (buff 32)))
  (let
    (
      (quiz (unwrap! (map-get? ModuleQuizzes {module-id: module-id}) (err ERR-MODULE-NOT-FOUND)))
      (module (unwrap! (map-get? Modules module-id) (err ERR-MODULE-NOT-FOUND)))
      (progress (default-to {attempts: u0, completed: false, score: u0, last-attempt: u0} (map-get? UserProgress {user: tx-sender, module-id: module-id})))
    )
    (asserts! (get status module) (err ERR-INVALID-STATUS))
    (try! (validate-answer-hash answer))
    (try! (validate-attempts progress))
    (let
      (
        (new-attempts (+ (get attempts progress) u1))
        (is-correct (is-eq (sha256 answer) (get answer-hash quiz)))
      )
      (map-set UserProgress {user: tx-sender, module-id: module-id}
        {
          attempts: new-attempts,
          completed: is-correct,
          score: (if is-correct u100 u0),
          last-attempt: block-height
        }
      )
      (if is-correct
        (begin
          (try! (as-contract (contract-call? .nft-trait mint tx-sender module-id)))
          (try! (as-contract (contract-call? .token-trait transfer (get reward-amount module) (as-contract tx-sender) tx-sender)))
          (print { event: "quiz-completed", user: tx-sender, module-id: module-id })
          (ok true)
        )
        (begin
          (print { event: "quiz-attempt-failed", user: tx-sender, module-id: module-id, attempts: new-attempts })
          (err ERR-INVALID-ANSWER)
        )
      )
    )
  )
)

(define-public (get-next-module-id)
  (ok (var-get next-module-id))
)

(define-public (get-max-attempts)
  (ok (var-get max-attempts))
)