"use client";

import { useEffect, useMemo, useState } from "react";
import { mostrarPlaca, normalizarPlaca } from "@/lib/formato";
import { supabase } from "@/lib/supabase";
import type { Veiculo } from "@/lib/tipos";

const CAMPOS = ["modelo", "ano", "chassi", "cor", "cliente"] as const;

export default function Veiculos() {
  const [lista, setLista] = useState<Veiculo[]>([]);
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");

  useEffect(() => {
    supabase().from("veiculos").select("*").order("placa").then(({ data, error }) => {
      if (error) setErro(error.message);
      setLista((data ?? []) as Veiculo[]);
    });
  }, []);

  const filtrada = useMemo(() => {
    const t = busca.trim().toUpperCase();
    if (!t) return lista;
    return lista.filter((v) => v.placa.includes(normalizarPlaca(t) || t) || v.modelo.toUpperCase().includes(t) || v.chassi.toUpperCase().includes(t) || v.cliente.toUpperCase().includes(t));
  }, [lista, busca]);

  async function salvar(v: Veiculo, campo: (typeof CAMPOS)[number], valor: string) {
    if (valor === v[campo]) return;
    setLista((l) => l.map((x) => (x.id === v.id ? { ...x, [campo]: valor } : x)));
    const { error } = await supabase().from("veiculos").update({ [campo]: valor }).eq("id", v.id);
    if (error) setErro(error.message);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Veículos</h1>
      <input className="campo max-w-md" placeholder="Buscar por placa, modelo, chassi ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      <div className="cartao overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">Placa</th><th className="px-1 py-2">Modelo</th><th className="px-1 py-2">Ano</th><th className="px-1 py-2">Chassi / VIN</th><th className="px-1 py-2">Cor</th><th className="px-1 py-2">Cliente</th></tr>
          </thead>
          <tbody>
            {filtrada.map((v) => (
              <tr key={v.id} className="border-b last:border-0">
                <td className="px-3 py-1 font-mono text-xs">{mostrarPlaca(v.placa)}</td>
                {CAMPOS.map((c) => (
                  <td key={c} className="px-1">
                    <input className="campo-tabela" defaultValue={v[c]} onBlur={(e) => salvar(v, c, e.target.value.trim())} />
                  </td>
                ))}
              </tr>
            ))}
            {filtrada.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Nenhum veículo.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
