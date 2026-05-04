import io
import pandas as pd
from typing import Any
from superset.utils.excel import quote_formulas


def df_to_excel(
        data_df: pd.DataFrame,
        header_df: pd.DataFrame,
        **kwargs: Any
) -> Any:
    
    output = io.BytesIO()

    # make sure formulas are quoted, to prevent malicious injections
    data_df = quote_formulas(data_df)

    # timezones are not supported
    for column in data_df.select_dtypes(include=["datetimetz"]).columns:
        data_df[column] = data_df[column].astype(str)

    with pd.ExcelWriter(output, engine="xlsxwriter") as writer:
        header_len = len(header_df)
        header_df.to_excel(writer, header=False, index=False, **kwargs)

        data_start_row = header_len + 1
        data_df.to_excel(writer, startrow=data_start_row, **kwargs)

        """ Пример. Удали коммент после имплементации 
        workbook  = writer.book
        worksheet = writer.sheets['Sheet1']

        num_format = workbook.add_format({'num_format': '#,#00.0'})
        # TODO: необходимо указывать индекс всех колонок которые флоаты
        worksheet.set_column(2,2, None, num_format)
        """

    return output.getvalue()


def multi_df_to_excel(
    excel_dict: dict[str, Any],
    **kwargs: Any      
) -> Any:
    
    output = io.BytesIO()
    max_sheet_base_length = 28

    with pd.ExcelWriter(output, engine="xlsxwriter") as writer:
        for sheet in excel_dict["sheets"]:
            base_name = sheet["sheet_name"][:max_sheet_base_length] 
            sheet_name = base_name
            
            # добавляем _номер к странице, если есть уже страница с таким же названием
            counter = 1
            while sheet_name in writer.sheets:
                suffix = f"_{counter}"
                # Обрезаем базу еще сильнее, если суффикс длинный (напр. _10)
                # больше 31 символа не может быть название страницы в екселе
                sheet_name = base_name[:(31 - len(suffix))] + suffix
                counter += 1

            header_df = sheet["header_df"]
            data_df = sheet["data_df"]

            # make sure formulas are quoted, to prevent malicious injections
            data_df = quote_formulas(data_df)

            # timezones are not supported
            for column in data_df.select_dtypes(include=["datetimetz"]).columns:
                data_df[column] = data_df[column].astype(str)

            header_len = len(header_df)
            header_df.to_excel(writer, sheet_name=sheet_name, header=False, index=False, **kwargs)

            data_start_row = header_len + 1
            data_df.to_excel(writer, sheet_name=sheet_name, startrow=data_start_row, **kwargs)

    return output.getvalue()

