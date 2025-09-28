import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV, buffCV, principalCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_ANSWER = 101;
const ERR_MODULE_NOT_FOUND = 102;
const ERR_ALREADY_COMPLETED = 103;
const ERR_INVALID_MODULE_ID = 104;
const ERR_INVALID_ANSWER_HASH = 105;
const ERR_INVALID_REWARD_AMOUNT = 106;
const ERR_INVALID_QUESTION_COUNT = 107;
const ERR_INVALID_DIFFICULTY = 108;
const ERR_INVALID_TIMESTAMP = 109;
const ERR_ATTEMPTS_EXCEEDED = 110;
const ERR_INVALID_PRINCIPAL = 111;
const ERR_TRANSFER_FAILED = 112;
const ERR_MINT_FAILED = 113;
const ERR_MODULE_ALREADY_EXISTS = 114;
const ERR_INVALID_DESCRIPTION = 115;
const ERR_INVALID_TITLE = 116;
const ERR_NO_ATTEMPTS_LEFT = 117;
const ERR_INVALID_STATUS = 118;
const ERR_UPDATE_NOT_ALLOWED = 119;
const ERR_INVALID_UPDATE_PARAM = 120;

interface Module {
  title: string;
  description: string;
  questionCount: number;
  difficulty: number;
  rewardAmount: number;
  timestamp: number;
  creator: string;
  status: boolean;
}

interface Quiz {
  answerHash: Uint8Array;
}

interface UserProgress {
  attempts: number;
  completed: boolean;
  score: number;
  lastAttempt: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class QuizEngineMock {
  state: {
    admin: string;
    maxAttempts: number;
    nextModuleId: number;
    modules: Map<number, Module>;
    moduleQuizzes: Map<number, Quiz>;
    userProgress: Map<string, UserProgress>;
    nftContract: string;
    tokenContract: string;
  } = {
    admin: "ST1ADMIN",
    maxAttempts: 3,
    nextModuleId: 1,
    modules: new Map(),
    moduleQuizzes: new Map(),
    userProgress: new Map(),
    nftContract: "SP000000000000000000002Q6VF78",
    tokenContract: "SP000000000000000000002Q6VF78",
  };
  blockHeight: number = 0;
  caller: string = "ST1USER";
  mintCalls: Array<{ to: string; tokenId: number }> = [];
  transferCalls: Array<{ amount: number; from: string; to: string }> = [];
  events: Array<{ event: string; [key: string]: any }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      admin: "ST1ADMIN",
      maxAttempts: 3,
      nextModuleId: 1,
      modules: new Map(),
      moduleQuizzes: new Map(),
      userProgress: new Map(),
      nftContract: "SP000000000000000000002Q6VF78",
      tokenContract: "SP000000000000000000002Q6VF78",
    };
    this.blockHeight = 0;
    this.caller = "ST1USER";
    this.mintCalls = [];
    this.transferCalls = [];
    this.events = [];
  }

  setNftContract(contract: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.nftContract = contract;
    return { ok: true, value: true };
  }

  setTokenContract(contract: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.tokenContract = contract;
    return { ok: true, value: true };
  }

  setMaxAttempts(newMax: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    this.state.maxAttempts = newMax;
    return { ok: true, value: true };
  }

  addModule(title: string, description: string, questionCount: number, difficulty: number, rewardAmount: number, answerHash: Uint8Array): Result<number> {
    const moduleId = this.state.nextModuleId;
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!title || title.length > 100) return { ok: false, value: ERR_INVALID_TITLE };
    if (description.length > 500) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (questionCount <= 0 || questionCount > 50) return { ok: false, value: ERR_INVALID_QUESTION_COUNT };
    if (difficulty < 1 || difficulty > 5) return { ok: false, value: ERR_INVALID_DIFFICULTY };
    if (rewardAmount <= 0) return { ok: false, value: ERR_INVALID_REWARD_AMOUNT };
    if (answerHash.length !== 32) return { ok: false, value: ERR_INVALID_ANSWER_HASH };
    if (this.state.modules.has(moduleId)) return { ok: false, value: ERR_MODULE_ALREADY_EXISTS };
    this.state.modules.set(moduleId, {
      title,
      description,
      questionCount,
      difficulty,
      rewardAmount,
      timestamp: this.blockHeight,
      creator: this.caller,
      status: true,
    });
    this.state.moduleQuizzes.set(moduleId, { answerHash });
    this.state.nextModuleId++;
    this.events.push({ event: "module-added", id: moduleId });
    return { ok: true, value: moduleId };
  }

  updateModuleStatus(moduleId: number, newStatus: boolean): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const module = this.state.modules.get(moduleId);
    if (!module) return { ok: false, value: ERR_MODULE_NOT_FOUND };
    this.state.modules.set(moduleId, { ...module, status: newStatus });
    this.events.push({ event: "module-status-updated", id: moduleId, status: newStatus });
    return { ok: true, value: true };
  }

  submitQuizAnswer(moduleId: number, answer: Uint8Array): Result<boolean> {
    const quiz = this.state.moduleQuizzes.get(moduleId);
    if (!quiz) return { ok: false, value: ERR_MODULE_NOT_FOUND };
    const module = this.state.modules.get(moduleId);
    if (!module) return { ok: false, value: ERR_MODULE_NOT_FOUND };
    if (!module.status) return { ok: false, value: ERR_INVALID_STATUS };
    if (answer.length !== 32) return { ok: false, value: ERR_INVALID_ANSWER_HASH };
    const progressKey = `${this.caller}-${moduleId}`;
    const progress = this.state.userProgress.get(progressKey) || { attempts: 0, completed: false, score: 0, lastAttempt: 0 };
    if (progress.completed) return { ok: false, value: ERR_ALREADY_COMPLETED };
    if (progress.attempts >= this.state.maxAttempts) return { ok: false, value: ERR_ATTEMPTS_EXCEEDED };
    const newAttempts = progress.attempts + 1;
    const isCorrect = this.compareHashes(this.sha256(answer), quiz.answerHash);
    this.state.userProgress.set(progressKey, {
      attempts: newAttempts,
      completed: isCorrect,
      score: isCorrect ? 100 : 0,
      lastAttempt: this.blockHeight,
    });
    if (isCorrect) {
      this.mintCalls.push({ to: this.caller, tokenId: moduleId });
      this.transferCalls.push({ amount: module.rewardAmount, from: "contract", to: this.caller });
      this.events.push({ event: "quiz-completed", user: this.caller, moduleId });
      return { ok: true, value: true };
    } else {
      this.events.push({ event: "quiz-attempt-failed", user: this.caller, moduleId, attempts: newAttempts });
      return { ok: false, value: ERR_INVALID_ANSWER };
    }
  }

  getModule(moduleId: number): Module | null {
    return this.state.modules.get(moduleId) || null;
  }

  getUserProgress(user: string, moduleId: number): UserProgress | null {
    return this.state.userProgress.get(`${user}-${moduleId}`) || null;
  }

  getQuizHash(moduleId: number): Quiz | null {
    return this.state.moduleQuizzes.get(moduleId) || null;
  }

  isModuleActive(moduleId: number): Result<boolean> {
    const module = this.state.modules.get(moduleId);
    if (!module) return { ok: false, value: ERR_MODULE_NOT_FOUND };
    return { ok: true, value: module.status };
  }

  getNextModuleId(): Result<number> {
    return { ok: true, value: this.state.nextModuleId };
  }

  getMaxAttempts(): Result<number> {
    return { ok: true, value: this.state.maxAttempts };
  }

  private sha256(data: Uint8Array): Uint8Array {
    return data;
  }

  private compareHashes(a: Uint8Array, b: Uint8Array): boolean {
    return a.every((val, index) => val === b[index]);
  }
}

describe("QuizEngine", () => {
  let contract: QuizEngineMock;

  beforeEach(() => {
    contract = new QuizEngineMock();
    contract.reset();
  });

  it("adds a module successfully", () => {
    contract.caller = "ST1ADMIN";
    const answerHash = new Uint8Array(32).fill(1);
    const result = contract.addModule("Health Basics", "Intro to health", 5, 2, 100, answerHash);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
    const module = contract.getModule(1);
    expect(module?.title).toBe("Health Basics");
    expect(module?.description).toBe("Intro to health");
    expect(module?.questionCount).toBe(5);
    expect(module?.difficulty).toBe(2);
    expect(module?.rewardAmount).toBe(100);
    expect(module?.status).toBe(true);
    expect(contract.events).toEqual([{ event: "module-added", id: 1 }]);
  });

  it("rejects add module by non-admin", () => {
    contract.caller = "ST1USER";
    const answerHash = new Uint8Array(32).fill(1);
    const result = contract.addModule("Health Basics", "Intro to health", 5, 2, 100, answerHash);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects invalid title", () => {
    contract.caller = "ST1ADMIN";
    const answerHash = new Uint8Array(32).fill(1);
    const result = contract.addModule("", "Intro to health", 5, 2, 100, answerHash);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TITLE);
  });

  it("updates module status successfully", () => {
    contract.caller = "ST1ADMIN";
    const answerHash = new Uint8Array(32).fill(1);
    contract.addModule("Health Basics", "Intro to health", 5, 2, 100, answerHash);
    const result = contract.updateModuleStatus(1, false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const module = contract.getModule(1);
    expect(module?.status).toBe(false);
    expect(contract.events[1]).toEqual({ event: "module-status-updated", id: 1, status: false });
  });

  it("submits correct answer successfully", () => {
    contract.caller = "ST1ADMIN";
    const answerHash = new Uint8Array(32).fill(1);
    contract.addModule("Health Basics", "Intro to health", 5, 2, 100, answerHash);
    contract.caller = "ST1USER";
    const result = contract.submitQuizAnswer(1, new Uint8Array(32).fill(1));
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const progress = contract.getUserProgress("ST1USER", 1);
    expect(progress?.completed).toBe(true);
    expect(progress?.score).toBe(100);
    expect(progress?.attempts).toBe(1);
    expect(contract.mintCalls).toEqual([{ to: "ST1USER", tokenId: 1 }]);
    expect(contract.transferCalls).toEqual([{ amount: 100, from: "contract", to: "ST1USER" }]);
    expect(contract.events[1]).toEqual({ event: "quiz-completed", user: "ST1USER", moduleId: 1 });
  });

  it("rejects incorrect answer", () => {
    contract.caller = "ST1ADMIN";
    const answerHash = new Uint8Array(32).fill(1);
    contract.addModule("Health Basics", "Intro to health", 5, 2, 100, answerHash);
    contract.caller = "ST1USER";
    const result = contract.submitQuizAnswer(1, new Uint8Array(32).fill(2));
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_ANSWER);
    const progress = contract.getUserProgress("ST1USER", 1);
    expect(progress?.completed).toBe(false);
    expect(progress?.score).toBe(0);
    expect(progress?.attempts).toBe(1);
    expect(contract.events[1]).toEqual({ event: "quiz-attempt-failed", user: "ST1USER", moduleId: 1, attempts: 1 });
  });

  it("rejects submission after max attempts", () => {
    contract.caller = "ST1ADMIN";
    const answerHash = new Uint8Array(32).fill(1);
    contract.addModule("Health Basics", "Intro to health", 5, 2, 100, answerHash);
    contract.caller = "ST1USER";
    contract.submitQuizAnswer(1, new Uint8Array(32).fill(2));
    contract.submitQuizAnswer(1, new Uint8Array(32).fill(2));
    contract.submitQuizAnswer(1, new Uint8Array(32).fill(2));
    const result = contract.submitQuizAnswer(1, new Uint8Array(32).fill(2));
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ATTEMPTS_EXCEEDED);
  });

  it("rejects submission on inactive module", () => {
    contract.caller = "ST1ADMIN";
    const answerHash = new Uint8Array(32).fill(1);
    contract.addModule("Health Basics", "Intro to health", 5, 2, 100, answerHash);
    contract.updateModuleStatus(1, false);
    contract.caller = "ST1USER";
    const result = contract.submitQuizAnswer(1, new Uint8Array(32).fill(1));
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_STATUS);
  });

  it("rejects submission if already completed", () => {
    contract.caller = "ST1ADMIN";
    const answerHash = new Uint8Array(32).fill(1);
    contract.addModule("Health Basics", "Intro to health", 5, 2, 100, answerHash);
    contract.caller = "ST1USER";
    contract.submitQuizAnswer(1, new Uint8Array(32).fill(1));
    const result = contract.submitQuizAnswer(1, new Uint8Array(32).fill(1));
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ALREADY_COMPLETED);
  });

  it("sets max attempts successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setMaxAttempts(5);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.maxAttempts).toBe(5);
  });

  it("gets next module id correctly", () => {
    const result = contract.getNextModuleId();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
  });

  it("gets max attempts correctly", () => {
    const result = contract.getMaxAttempts();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(3);
  });

  it("checks if module is active", () => {
    contract.caller = "ST1ADMIN";
    const answerHash = new Uint8Array(32).fill(1);
    contract.addModule("Health Basics", "Intro to health", 5, 2, 100, answerHash);
    const result = contract.isModuleActive(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });
});