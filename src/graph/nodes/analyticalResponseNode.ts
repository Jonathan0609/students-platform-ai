import { AIMessage } from "langchain";
import {
	AnalyticalResponseSchema,
	getErrorResponsePrompt,
	getMultiStepSynthesisPrompt,
	getSystemPrompt,
	getUserPromptTemplate,
} from "../../prompts/v1/analyticalResponse.ts";
import type { OpenRouterService } from "../../services/openrouterService.ts";
import type { GraphState } from "../graph.ts";

async function handleErrorResponse(
	state: GraphState,
	llmClient: OpenRouterService,
): Promise<Partial<GraphState>> {
	const systemPrompt = getSystemPrompt();
	const userPrompt = getErrorResponsePrompt(state.error!, state.question);

	const { data, error } = await llmClient.generateStructured(
		systemPrompt,
		userPrompt,
		AnalyticalResponseSchema,
	);

	if (error) {
		return {
			messages: [new AIMessage(`Ocorreu um erro: ${error}`)],
			error,
			answer: `Ocorreu um erro: ${error}`,
			followUpQuestions: [],
		};
	}

	return {
		messages: [new AIMessage(data?.answer!)],
		answer: data?.answer,
		followUpQuestions: data?.followUpQuestions,
	};
}

async function handleSuccessResponse(
	state: GraphState,
	llmClient: OpenRouterService,
): Promise<Partial<GraphState>> {
	const systemPrompt = getSystemPrompt();
	let _userPrompt: string;

	if (
		state.isMultiStep &&
		state.subQuestions?.length &&
		state.subQuestions.length &&
		state.subQueries?.length
	) {
		console.log("Retornando relatório");

		const stepsData =
			state.subResults?.map((results, index) => ({
				stepNumber: index + 1,
				question: state.subQuestions![index],
				results: JSON.stringify(results),
			})) ?? [];

		_userPrompt = getMultiStepSynthesisPrompt(state.question!, stepsData);
	} else {
		_userPrompt = getUserPromptTemplate(
			state.question!,
			JSON.stringify(state.dbResults),
		);
	}

	const { data, error } = await llmClient.generateStructured(
		systemPrompt,
		_userPrompt,
		AnalyticalResponseSchema,
	);

	if (error) {
		console.log("Errro na validação do analytical");

		return { error: `Geração da resposta com erro: ${error}` };
	}

	return {
		messages: [new AIMessage(data?.answer!)],
		answer: data?.answer,
		followUpQuestions: data?.followUpQuestions,
	};
}

export function createAnalyticalResponseNode(llmClient: OpenRouterService) {
	return async (state: GraphState): Promise<Partial<GraphState>> => {
		try {
			if (state.error) {
				return await handleErrorResponse(state, llmClient);
			}

			return await handleSuccessResponse(state, llmClient);
		} catch (error: any) {
			console.error("Error generating analytical response:", error.message);
			return {
				...state,
				error: `Response generation failed: ${error.message}`,
			};
		}
	};
}
