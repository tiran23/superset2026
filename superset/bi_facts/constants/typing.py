from typing import Dict, Union, List

# Basic types
Record = Dict[str, str]
FormulaMap = Dict[str, str]
TypeMap = Dict[str, str]
BiFactListDict = Dict[str, Union[str, int, None]]

# Parsing result types
ParsedResult = Dict[str, Union[str, int, None]]
ParsingError = Dict[str, Union[str, int]]
AllParsedResults = Dict[str, Union[int, List[ParsedResult], List[ParsingError]]]

# Statistics and batch processing types
ParsedStats = Dict[str, Union[int, List[ParsedResult], List[ParsingError]]]
BatchUpdates = Dict[str, str]
ParserData = List[Dict[str, str]]

# Import result types
ImportResult = Dict[str, Union[str, int, None]]
ImportErrorFacts = Dict[str, Dict[str, Union[str, int, None]]]
ImportStats = Dict[str, Union[int, List[ImportResult], List[ImportErrorFacts]]]

# Filters for receiving types
FiltersForReceiving = List[Dict[str, Union[str, bool]]]