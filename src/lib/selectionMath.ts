/**
 * Heuristic to decide whether a highlighted PDF text selection contains
 * mathematical notation, equations, formulas, or quantitative derivations
 * where "Derive" and "Steps" make sense (ported & refined from Know v1).
 */
export function selectionLooksLikeMath(raw: string): boolean {
  const t = raw.trim();
  if (t.length < 2) return false;

  // Explicit LaTeX commands or environments
  if (/\\[a-zA-Z]{2,}/.test(t)) return true;

  // Math Unicode symbols (operators, calculus, relations, logic, arrows, sub/superscripts)
  if (
    /[∑∫√∂∇∞±×·÷≤≥≠≈≡≅∝∼∈∉⊂⊆⊃⊇⊕⊗⊙∧∨∀∃⇒⇔→↦⟨⟩‖⊢⊨⊥∥∠⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]/.test(t)
  ) {
    return true;
  }

  // Subscript / superscript syntax like v_s, H_e, 10^15, x_{ij}, WSe_2
  if (/[A-Za-z0-9]\^(\d|\{|\(|\[|-)/.test(t) || /[A-Za-z]_([A-Za-z0-9]|\{)/.test(t)) {
    return true;
  }

  // Greek letters (common in physics/ML/math formulas)
  const greekCount = (t.match(/[\u0370-\u03FF]/g) || []).length;
  if (greekCount >= 1 && t.length < 80) return true;
  if (greekCount >= 2) return true;

  // Explicit equation relations with variables/expressions (e.g. H = H_e + H_ph, R + T < 1, Q = 500)
  if (/[A-Za-z0-9)\]]\s*(=|<|>)\s*[A-Za-z0-9(\[\-+]/.test(t)) return true;

  // Functional notation with math variables like g(q), f(x), R(f), O(n log n)
  if (/\b[A-Za-z]\([A-Za-z0-9,\s+\-*/]+\)/.test(t)) return true;

  // Derivative ratios like dy/dx, ∂f/∂t
  if (/\b(?:d|D|∂)\s*[a-zA-Z]\s*\/\s*(?:d|D|∂)\s*[a-zA-Z]\b/.test(t)) return true;

  // Explicit proof/equation/theorem keywords when short/focused
  if (
    t.length < 280 &&
    /\b(equation|eq\.\s*\(?\d|theorem|lemma|corollary|proposition|proof|hamiltonian|lagrangian|eigenvalue|eigenvector|integral|derivative|gradient|jacobian|hessian|matrix|inequality|bound|convergence|operator|dispersion relation)\b/i.test(
      t
    )
  ) {
    return true;
  }

  return false;
}
